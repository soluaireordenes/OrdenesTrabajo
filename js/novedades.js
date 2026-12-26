// Novedades operativas y códigos de reporte.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   MÓDULO: NOVEDADES OPERATIVAS DE PLANTA
   Replica la estructura del informe INF-N-XX:
   Código, Título, Fecha/Horas del evento, Descripción
   del problema, Análisis, Consecuencias, Acciones
   ejecutadas, Acciones correctivas, Acciones de mejora,
   Evidencias gráficas (fotos con título+descripción) y
   firmas de Elaborado/Revisado.
══════════════════════════════════════════════ */

const NOVEDADES_COLS = [
  'Codigo','Titulo','FechaEvento','HoraEvento','HoraInicio','HoraEstabilizacion','TiempoTotalMin',
  'DescripcionProblema','AnalisisEvento','Consecuencias','AccionesEjecutadas','AccionesCorrectivas','AccionesMejora',
  'ElaboradoNombre','ElaboradoCargo','ElaboradoTel','RevisadoNombre','RevisadoCargo','RevisadoTel',
  'Correo','FechaRegistro','Estado','HoraFin','TiempoInicioFinMin','TiempoFinEstabilizacionMin',
  'FechaFin','FechaEstabilizacion',
  // Columnas del rediseño 2026: los informes ahora se digitan con año y
  // número manuales (para poder cargar históricos) y se adjunta el PDF real
  // del informe en vez de llenar los campos. Se agregan al final para que las
  // filas viejas se sigan leyendo sin tocar nada.
  'Anio','NumeroInforme','InformeDriveFileId','InformeUrlVer','InformeArchivoNombre'
];

// Tipos de informe del rediseño: reemplazan a INF-N/INF-E para los informes
// nuevos (los viejos siguen viéndose como histórico). El label es lo que se
// muestra en el menú; el prefijo arma el código PREFIJO-AÑO-NÚMERO.
const NOVEDADES_TIPOS = [
  { prefijo: 'INF-OI',  label: 'INF-OI',  color: '#2563eb' },
  { prefijo: 'INF-SA',  label: 'INF-SA',  color: '#f97316' },
  { prefijo: 'INF-EXT', label: 'INF-EXT', color: '#16a34a' },
];

/** Devuelve el prefijo de tipo de un informe a partir de su código. Se compara
 *  con el prefijo + '-' para que 'INF-EXT-...' no se confunda con el histórico
 *  'INF-E'. Los códigos viejos caen en INF-N / INF-E; cualquier otro, 'Otro'. */
function _tipoNovedadPrefijo(codigo) {
  const c = String(codigo || '');
  const t = NOVEDADES_TIPOS.find(t => c.startsWith(t.prefijo + '-'));
  if (t) return t.prefijo;
  if (c.startsWith('INF-E')) return 'INF-E';
  if (c.startsWith('INF-N')) return 'INF-N';
  return 'Otro';
}
// Primer año que se puede elegir al cargar informes (de 2024 en adelante).
const NOVEDADES_ANIO_MINIMO = 2024;

/** Código de un informe nuevo: PREFIJO-AÑO-NÚMERO (ej. INF-OI-2024-05). */
function _codigoNovedadManual(prefijo, anio, numero) {
  const n = String(numero).replace(/\D/g, '');
  return prefijo + '-' + anio + '-' + n.padStart(2, '0');
}

// Fecha por defecto desde la que se cuentan los "Días sin Novedades" —
// solo se usa mientras todavía no se haya registrado ninguna fecha en la
// hoja "RachaNovedades" (ver registrarNovedadRacha() más abajo, que es la
// forma normal de fijar/reiniciar el contador desde la interfaz).
const NOVEDADES_DIAS_SIN_BASE_DEFAULT = '2026-07-31';

/** Convierte un objeto Date a 'YYYY-MM-DD' en hora LOCAL (nunca usar
 *  toISOString() para esto: usa UTC y puede correr la fecha un día). */
function _isoLocal(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** Filtro Desde/Hasta de las tablas "Reportes Registrados" de cada
 *  formulario técnico — arrancan vacíos a propósito (ver
 *  _filtrarReportesPorFecha): no se muestra ninguna fila hasta que el
 *  usuario elija una fecha o rango, para no cargar de una vez cientos de
 *  filas históricas migradas. No se toca si el usuario ya escribió algo
 *  (p. ej. al volver a esta pestaña tras guardar un reporte). */
function _inicializarFiltroFechaReporte(prefix) {
  // Sin default: los campos quedan como estén (vacíos la primera vez).
}

/** Filtra una lista de reportes (cada uno con .Fecha 'YYYY-MM-DD') según
 *  los inputs {prefix}_filtroDesde / {prefix}_filtroHasta. Si ambos están
 *  vacíos, no se muestra nada — hay que elegir una fecha o rango primero. */
function _filtrarReportesPorFecha(lista, prefix) {
  const desde = document.getElementById(prefix + '_filtroDesde')?.value;
  const hasta = document.getElementById(prefix + '_filtroHasta')?.value;
  if (!desde && !hasta) return [];
  return lista.filter(r => {
    const f = r.Fecha || '';
    if (desde && f < desde) return false;
    if (hasta && f > hasta) return false;
    return true;
  });
}

/** Estado vacío de la tabla: distingue "todavía no elegiste fecha" de
 *  "no hay reportes en ese rango". */
function _estadoVacioFiltroFecha(prefix) {
  const desde = document.getElementById(prefix + '_filtroDesde')?.value;
  const hasta = document.getElementById(prefix + '_filtroHasta')?.value;
  return (!desde && !hasta)
    ? _estadoVacio({ icono: 'calendario', titulo: 'Elige las fechas', detalle: 'Pon una fecha o un rango arriba (Desde/Hasta) para ver los reportes.' })
    : _estadoVacio({ icono: 'calendario', titulo: 'No hay reportes en esas fechas', detalle: 'Cambia el rango de fechas para ver otros.' });
}

/* ── Reportes técnicos: se baja solo lo reciente ──
   Las pestañas de reportes técnicos crecen todos los días (la de
   compresores, unas 15.000 filas al año). Antes cada una bajaba su historia
   completa al abrirse y otra vez después de cada guardado, aunque su tabla
   no muestra nada hasta que se eligen fechas. Ahora se bajan los últimos
   días —ahí también viene el último código, para numerar el siguiente— y lo
   más viejo solo cuando el filtro Desde/Hasta lo pide. */
const REPORTES_DIAS_RECIENTES = 7;
const _reportesCubiertosDesde = {}; // hoja → 'YYYY-MM-DD' desde la que se tiene todo ('' = la hoja entera)
const _reportesEnCamino = {};       // hoja → desde qué fecha se está bajando ahora mismo

/** Desde qué fecha hacen falta los reportes de una pestaña: los últimos
 *  días, o lo que pida su filtro si va más atrás ('' = toda la historia,
 *  como cuando solo se pone "Hasta"). */
function _desdeNecesarioReportes(prefix) {
  const d = new Date(); d.setDate(d.getDate() - REPORTES_DIAS_RECIENTES);
  const reciente = _isoLocal(d);
  const desde = document.getElementById(prefix + '_filtroDesde')?.value || '';
  const hasta = document.getElementById(prefix + '_filtroHasta')?.value || '';
  if (!desde && hasta) return '';
  return desde && desde < reciente ? desde : reciente;
}

/** Los reportes (sin los eliminados, del más nuevo al más viejo) desde una
 *  fecha, o todos si `desde` viene vacío. */
async function _leerReportesTecnicos(nombre, desde) {
  const filas = desde ? await _leerReportesDelRango(nombre, desde, _isoLocal(new Date())) : await _leerHojaGenerica(nombre);
  return filas
    .filter(f => f.Estado !== 'Eliminada')
    .sort((a, b) => (b.Fecha || '').localeCompare(a.Fecha || '') || (b.FechaRegistro || '').localeCompare(a.FechaRegistro || ''));
}

/** Para el inicializar de cada pestaña: lo reciente más lo que ya pida el
 *  filtro. Con eso mismo se pone al día su barra de avance. */
async function _cargarReportesTecnicos(prefix, nombre) {
  const desde = _desdeNecesarioReportes(prefix), sede = operacionActual;
  let filas = null;
  try { filas = await _leerReportesTecnicos(nombre, desde); } finally { _avanceConLaLista(sede, nombre, filas); }
  _reportesCubiertosDesde[nombre] = desde;
  return filas;
}

/** Al pintar la tabla: si el filtro pide fechas que todavía no se han
 *  bajado, las trae, las guarda con `guardar` y vuelve a pintar con
 *  `pintar`. Devuelve true mientras va a buscarlas. */
function _traerReportesSiFaltan(prefix, nombre, guardar, pintar) {
  const necesario = _desdeNecesarioReportes(prefix);
  const cubierto = _reportesCubiertosDesde[nombre];
  const alcanza = (tiene, pide) => tiene === '' || (pide !== '' && pide >= tiene);
  if (cubierto === undefined || alcanza(cubierto, necesario)) return false;
  const wrap = document.getElementById(prefix + '_tablaWrap');
  if (wrap) wrap.innerHTML = '<div class="vacio-tabla">Cargando los reportes de esas fechas…</div>';
  const enCamino = _reportesEnCamino[nombre];
  if (enCamino !== undefined && alcanza(enCamino, necesario)) return true; // ya vienen; al llegar se pinta
  _reportesEnCamino[nombre] = necesario;
  _leerReportesTecnicos(nombre, necesario)
    .then(filas => {
      // Si mientras tanto llegó algo que cubre más, se deja eso.
      const actual = _reportesCubiertosDesde[nombre];
      if (actual === undefined || !alcanza(actual, necesario)) {
        guardar(filas);
        _reportesCubiertosDesde[nombre] = necesario;
      }
      pintar();
    })
    .catch(e => { if (wrap) wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`; })
    .finally(() => { if (_reportesEnCamino[nombre] === necesario) delete _reportesEnCamino[nombre]; });
  return true;
}

/** Lee de Sheets el historial de fechas registradas en "RachaNovedades"
 *  (cada una reinició el contador de días sin novedades), ordenadas de
 *  más antigua a más reciente. Crea la hoja si todavía no existe. */
async function obtenerRachaNovedades() {
  await asegurarHoja(SH.rachaNovedades, RACHA_NOVEDADES_COLS);
  const filas = await leerHojaGenericaCacheada(SH.rachaNovedades);
  return filas
    .filter(f => f.Fecha)
    .map(f => ({ fecha: f.Fecha, registradoPor: f.RegistradoPor || '' }))
    .sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);
}

/** Registra en Sheets una nueva fecha de novedad — a partir de ahí el
 *  contador y la gráfica se reinician desde ese día. */
async function registrarFechaRacha(fecha) {
  await asegurarHoja(SH.rachaNovedades, RACHA_NOVEDADES_COLS);
  await appendHoja(SH.rachaNovedades, [[fecha, currentUser?.name || currentUser?.email || '']]);
}

/** Botón "Registrar y reiniciar contador" del calendario de novedades. */
async function registrarNovedadRacha() {
  if (!esAdmin()) { alert('Solo un administrador puede registrar novedades.'); return; }
  const input = document.getElementById('novRachaFecha');
  const fecha = input.value;
  if (!fecha) { alert('Selecciona primero la fecha de la novedad.'); return; }
  const hoyIso = _isoLocal(new Date());
  if (fecha > hoyIso) { alert('La fecha no puede ser futura.'); return; }
  const yaExiste = (await obtenerRachaNovedades()).some(r => r.fecha === fecha);
  if (yaExiste) { alert('Ya hay una novedad registrada en esa fecha.'); return; }
  if (!(await confirmarAccion({
    titulo: '¿Registrar una novedad el ' + fmtFecha(fecha) + '?',
    texto: 'Esto reinicia el contador de "Días sin novedades" desde esa fecha.',
    aceptar: 'Registrar y reiniciar' }))) return;
  try {
    await registrarFechaRacha(fecha);
    input.value = '';
    await renderDiasSinNovedades();
    await renderGraficaRachaDiasSinNovedades();
  } catch (e) {
    alert('No se pudo registrar la novedad: ' + e.message);
  }
}

/** Quita una fecha del historial (por si se registró una equivocada) —
 *  reescribe toda la hoja sin esa fila. */
async function eliminarFechaRacha(fecha) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar registros de días sin novedades.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar el registro del ' + fmtFecha(fecha) + '?', aceptar: 'Eliminar registro', peligro: true }))) return;
  try {
    const restantes = (await obtenerRachaNovedades()).filter(r => r.fecha !== fecha);
    const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
    const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
    const resp = await fetch(base + '/values/' + encodeURIComponent(SH.rachaNovedades + '!A2:B10000') + ':clear', { method: 'POST', headers: hdrs });
    if (!resp.ok) {
      if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
      const txt = await resp.text();
      let msg = 'Error ' + resp.status;
      try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
      throw new Error(msg);
    }
    _invalidarCacheHoja(SH.rachaNovedades);
    if (restantes.length) await appendHoja(SH.rachaNovedades, restantes.map(r => [r.fecha, r.registradoPor]));
    await renderDiasSinNovedades();
    await renderGraficaRachaDiasSinNovedades();
  } catch (e) {
    alert('No se pudo eliminar: ' + e.message);
  }
}

/** Lista compacta de fechas ya registradas, debajo del calendario. */
function renderHistorialRacha(racha) {
  const cont = document.getElementById('novRachaHistorial');
  if (!cont) return;
  if (!racha.length) {
    cont.innerHTML = '<span class="nota-tenue">Aún no hay novedades registradas — el contador usa el ' + fmtFecha(NOVEDADES_DIAS_SIN_BASE_DEFAULT) + ' por defecto.</span>';
    return;
  }
  cont.innerHTML = '<div style="font-size:11px;font-weight:700;color:var(--text3);margin-bottom:5px">Historial de novedades registradas</div>' +
    [...racha].reverse().map(r =>
      `<span style="display:inline-flex;align-items:center;gap:5px;background:var(--brand-light);color:var(--brand);border-radius:12px;padding:3px 6px 3px 10px;margin:2px 5px 2px 0;font-size:12px">
        ${fmtFecha(r.fecha)}${r.registradoPor ? ' · ' + esc(r.registradoPor) : ''}
        <button class="solo-admin" data-onclick="eliminarFechaRacha(${_jsArg(r.fecha)})" title="Eliminar este registro" style="background:none;border:none;color:var(--warn-tx);cursor:pointer;font-weight:800;padding:0 2px;line-height:1;font-size:14px">×</button>
      </span>`
    ).join('');
}

/** Pinta la franja de días sin novedades contando desde la fecha más
 *  reciente registrada en "RachaNovedades" hasta hoy (o desde
 *  NOVEDADES_DIAS_SIN_BASE_DEFAULT si todavía no hay ninguna registrada). */
async function renderDiasSinNovedades() {
  const el = document.getElementById('novDiasSinNovedades');
  const sub = document.getElementById('novDiasSinNovedadesDesde');
  if (!el) return;
  let base = NOVEDADES_DIAS_SIN_BASE_DEFAULT;
  try {
    const racha = await obtenerRachaNovedades();
    if (racha.length) base = racha[racha.length - 1].fecha;
    renderHistorialRacha(racha);
  } catch (e) { /* si falla la lectura, se sigue mostrando con la fecha por defecto */ }
  const fechaBase = _fechaLocalDesdeString(base);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const dias = Math.max(0, Math.round((hoy - fechaBase) / 86400000));
  el.textContent = dias.toLocaleString('es-CO');
  document.getElementById('novDiasTexto').textContent = (dias === 1 ? 'día' : 'días') + ' sin novedades';
  sub.textContent = 'Desde el ' + fmtFecha(base);
}

/** Pinta una barra por cada informe de novedad registrado (INF-N o INF-E,
 *  usa allNovedades — la lista completa, sin filtros de mes/año/tipo) —
 *  la altura de cada barra es cuántos días pasaron desde el evento
 *  anterior, sin importar de qué evento se trate. El primer evento se mide
 *  contra NOVEDADES_DIAS_SIN_BASE_DEFAULT, el mismo punto de partida que
 *  usa el contador de "Días sin Novedades". */
async function renderGraficaRachaDiasSinNovedades() {
  const canvas = document.getElementById('chartRachaDiasSinNovedades');
  const leyenda = document.getElementById('rachaLeyendaEventos');
  if (!canvas || !(await _cargarGraficas())) return;

  // Cuentan como "novedad" los tres tipos nuevos (INF-OI/SA/EXT) y el
  // histórico INF-N; se excluye el histórico INF-E (Energía), que es otro
  // tipo de reporte, no una novedad.
  // Usa la lista YA filtrada (mes/año/tipo/búsqueda) para que el filtro de
  // arriba mueva también esta gráfica; se excluye INF-E (Energía), que no es
  // una novedad.
  const eventos = novedadesFiltradasActual
    .filter(n => n.FechaEvento && _tipoNovedadPrefijo(n.Codigo) !== 'INF-E')
    .slice()
    .sort((a, b) => (a.FechaEvento + (a.HoraInicio || '')).localeCompare(b.FechaEvento + (b.HoraInicio || '')));

  if (window._chartRachaDiasSinNovedades) { window._chartRachaDiasSinNovedades.destroy(); window._chartRachaDiasSinNovedades = null; }

  if (!eventos.length) {
    if (leyenda) leyenda.innerHTML = '<div style="text-align:center;color:var(--text3);font-size:12px">Aún no hay eventos de novedad registrados.</div>';
    return;
  }

  // Serie DIARIA en forma de "sierra": el contador de días sin novedad sube
  // de a un día con el paso del tiempo y cae a 0 el día en que se registra
  // una novedad, para luego volver a subir hasta la siguiente — así cada
  // tramo entre novedades se ve como un pico. Antes era un punto por evento
  // (la altura = días desde el anterior); ahora es una línea continua día a
  // día que hace visible el "subir y caer".
  const MS = 86400000;
  const primer = _fechaLocalDesdeString(eventos[0].FechaEvento); primer.setHours(0, 0, 0, 0);
  const ultimo = _fechaLocalDesdeString(eventos[eventos.length - 1].FechaEvento); ultimo.setHours(0, 0, 0, 0);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  // La sierra llega hasta hoy (o hasta la última novedad si fuera futura),
  // para que el tramo que está creciendo AHORA también se vea.
  const fin = new Date(Math.max(hoy.getTime(), ultimo.getTime()));
  const fechasEvento = new Set(eventos.map(n => (n.FechaEvento || '').slice(0, 10)));

  const labels = [], dias = [], esEvento = [];
  let ultimoReset = primer;  // la primera novedad es el arranque de la sierra
  for (let t = primer.getTime(); t <= fin.getTime(); t += MS) {
    const d = new Date(t);
    const evento = fechasEvento.has(_isoLocal(d));
    if (evento) ultimoReset = d;
    labels.push(d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit' }));
    dias.push(evento ? 0 : Math.round((d - ultimoReset) / MS));
    esEvento.push(evento);
  }

  // Solo se dibuja un punto marcado en los vértices de la sierra: el día de
  // cada novedad (la caída a 0) y la cima justo antes de la siguiente novedad
  // (y la punta de hoy). El resto de los días van sin punto para no saturar.
  const radios = dias.map((v, i) => {
    const cima = i < dias.length - 1 && v > dias[i + 1];       // día previo a una caída
    const puntaHoy = i === dias.length - 1;
    return (esEvento[i] || cima || puntaHoy) ? 4 : 0;
  });
  const coloresPunto = dias.map((v, i) => esEvento[i] ? '#b91c1c' : '#15803d');

  window._chartRachaDiasSinNovedades = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{
      label: 'Días sin novedad', data: dias,
      borderColor: '#15803d', backgroundColor: 'rgba(21,128,61,.18)',
      fill: true, tension: 0.35, borderWidth: 2.5,
      pointRadius: radios, pointHoverRadius: 6,
      pointBackgroundColor: coloresPunto, pointBorderColor: '#fff', pointBorderWidth: 1.5,
    }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => esEvento[ctx.dataIndex]
          ? ' Novedad registrada (el contador vuelve a 0)'
          : ' ' + ctx.raw + ' día(s) sin novedad' } },
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Días' } },
        x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
      },
    },
  });

  if (leyenda) {
    // Las etiquetas de abajo siguen resumiendo cada novedad con los días que
    // pasaron desde la anterior (el alto del pico correspondiente).
    let anterior = primer;
    leyenda.innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center">' +
      eventos.map((n, i) => {
        const f = _fechaLocalDesdeString(n.FechaEvento); f.setHours(0, 0, 0, 0);
        const gap = Math.max(0, Math.round((f - anterior) / MS));
        anterior = f;
        return `<span style="background:var(--brand-light);color:var(--brand);border-radius:12px;padding:3px 10px;font-size:12px">
          ${esc(fmtFecha(n.FechaEvento))}: <b>${gap}</b> día(s) desde ${i === 0 ? 'el punto de partida' : 'la anterior'}
        </span>`;
      }).join('') + '</div>';
  }
}
const FOTOS_NOVEDADES_COLS = ['Codigo','#','DriveFileId','UrlVer','UrlDescarga','Titulo','Descripcion','SubidoPor','Fecha'];

let allNovedades = [];

/** Lee una hoja completa y la devuelve como lista de objetos (clave = encabezado).
 *  Si la petición falla (cuota, red, etc.) hay que avisar en vez de tratarlo
 *  como "la hoja está vacía" — si no, un error transitorio hacía ver como si
 *  todas las novedades hubieran desaparecido, aunque los datos sí estén en
 *  Sheets. inicializarPanelNovedades() ya tiene un catch que muestra el
 *  error en pantalla en vez de una lista vacía silenciosa. */
async function _leerHojaGenerica(nombre) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const r = await fetch(base + '/values/' + encodeURIComponent(nombre + '!A:ZZ'),
    { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!r.ok) {
    const t = await r.text();
    let msg = 'Error ' + r.status;
    try { msg = JSON.parse(t).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('No se pudo leer la hoja ' + nombre + ': ' + msg);
  }
  const d = await r.json();
  if (!d.values || d.values.length < 2) return [];
  const cols = d.values[0];
  return d.values.slice(1).map((row, i) => _filaComoObjeto(cols, row, { _row: i + 2 }));
}

/** Igual, para una pestaña que puede no existir todavía: si no está, no hay
 *  filas. La usan quienes solo pueden leer una pestaña (la configuración de
 *  la sede: el proxy no deja a un operario crearla ni escribirle encabezados). */
async function _leerHojaSiExiste(nombre) {
  try { return await _leerHojaGenerica(nombre); } catch (e) {
    if (/parse range/i.test(e.message)) return [];
    throw e;
  }
}

/** Carga todos los informes de novedad (con sus fotos) desde la hoja de la
 *  sede activa.
 *
 *  Antes reescribía la fila 1 de las dos hojas con NOVEDADES_COLS en cada
 *  visita, de cualquier usuario: dos escrituras por visita y, si alguien
 *  agregaba o movía una columna a mano, los datos quedaban debajo del
 *  encabezado equivocado. Ahora solo se agregan los que falten (al final) y
 *  las escrituras van por nombre de columna. */
async function cargarNovedadesDeSheets() {
  await asegurarHoja(SH.novedades, NOVEDADES_COLS);
  await asegurarHoja(SH.fotosNovedades, FOTOS_NOVEDADES_COLS);

  const [filas, fotos] = await Promise.all([
    _leerHojaGenerica(SH.novedades),
    _leerHojaGenerica(SH.fotosNovedades),
  ]);

  const novedades = filas
    .filter(f => f.Codigo && f.Estado !== 'Eliminada')
    .map(f => ({ ...f, fotos: [] }));

  const idx = {};
  novedades.forEach(n => { idx[n.Codigo] = n; });

  fotos.forEach(f => {
    if (f.Codigo && idx[f.Codigo]) {
      idx[f.Codigo].fotos.push({
        driveFileId: f.DriveFileId || '',
        urlVer:      f.UrlVer || '',
        titulo:      f.Titulo || '',
        descripcion: f.Descripcion || '',
        subidoPor:   f.SubidoPor || '',
        fecha:       f.Fecha || '',
      });
    }
  });

  allNovedades = novedades.sort((a, b) => (b.FechaEvento || '').localeCompare(a.FechaEvento || ''));
  _poblarFiltroAnioNovedades();
  return allNovedades;
}

/** Llena el menú de años del filtro de Novedades con los años que de verdad
 *  aparecen en los informes, más un margen hacia adelante — antes estaba fijo
 *  en 2026–2035 y dejaba por fuera los informes de 2024/2025. Conserva la
 *  selección que el usuario ya tuviera puesta. */
function _poblarFiltroAnioNovedades() {
  const sel = document.getElementById('novFiltroAnio');
  if (!sel) return;
  const seleccionActual = sel.value;
  const anioActual = new Date().getFullYear();
  const aniosDato = allNovedades
    .map(n => (n.FechaEvento || '').slice(0, 4))
    .filter(a => /^\d{4}$/.test(a))
    .map(Number);
  // 2024 es el año de arranque de los informes; hacia adelante se mantiene el
  // mismo tope que traía el listado fijo (año actual + 9).
  const minAnio = Math.min(2024, anioActual, ...aniosDato);
  const maxAnio = Math.max(anioActual + 9, ...aniosDato);
  let opts = '<option value="">Año</option>';
  for (let a = minAnio; a <= maxAnio; a++) opts += `<option value="${a}">${a}</option>`;
  sel.innerHTML = opts;
  sel.value = seleccionActual;
}

/** Genera el siguiente código (INF-N-XX o INF-E-XX), cada prefijo con su propia numeración */
/* ══════════════════════════════════════════════
   CÓDIGOS DE REPORTE QUE NO SE REPITAN

   El correlativo se calculaba sobre lo que tenía ESE celular en memoria:
   max + 1 sobre la lista ya cargada. Dos operarios reportando a la misma
   hora —que es lo normal, con seis franjas fijas al día y veintitrés
   equipos— sacaban los dos el mismo RC-0412. Y si uno de los dos tenía la
   lista desactualizada, ni siquiera hacía falta que fuera al mismo tiempo.

   El código no es decorativo: es lo que usa el sistema para encontrar la
   fila. Al borrar un reporte, el find() por código marcaba como eliminado
   el primero que coincidiera, que podía ser el del otro operario.

   Repartir correlativos sin repetir no se puede desde el navegador: haría
   falta un contador con candado del lado del servidor, y aquí cada celular
   escribe directo en la hoja. Así que el número se queda como referencia
   legible —para que la tabla siga leyéndose igual— y la identidad la da una
   cola corta y aleatoria: RC-0412-A3F9. Es la misma decisión que se tomó en
   su momento con el NumeroOrden (ver generarNumeroOrdenUnico).

   Los regex que leen el correlativo siguen funcionando: RC-(\d+) encuentra
   el 0412 igual, con cola o sin ella, así que los códigos viejos y los
   nuevos conviven sin tocar nada.
══════════════════════════════════════════════ */
function _codigoConsecutivoUnico(prefijo, filas, digitos) {
  const re = new RegExp('^' + prefijo + '-(\\d+)');
  let max = 0;
  (filas || []).forEach(f => {
    const m = String((f && f.Codigo) || '').match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  const numero = prefijo + '-' + String(max + 1).padStart(digitos, '0');
  // Seis caracteres tomados uno a uno del alfabeto, no bytes convertidos a
  // base36: un byte llega apenas hasta "73", así que dos bytes daban 65.536
  // combinaciones y no el millón y medio que aparentaban. Con esa cola, mil
  // códigos seguidos traían ocho repetidos. Así son 36^6, más de dos mil
  // millones, y en cien mil no se repite ninguno.
  const ALFABETO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let codigo;
  do {
    const azar = new Uint8Array(6);
    crypto.getRandomValues(azar);
    codigo = numero + '-' + Array.from(azar).map(b => ALFABETO[b % 36]).join('');
  } while ((filas || []).some(f => f && f.Codigo === codigo));
  return codigo;
}

/** Se llama cada vez que se entra a la pestaña Novedades */
async function inicializarPanelNovedades() {
  renderDiasSinNovedades().catch(() => {});
  const wrap = document.getElementById('novTablaWrap');
  wrap.innerHTML = _htmlSkeletonTabla(6, 5);
  try {
    await cargarNovedadesDeSheets();
    // Las gráficas (sierra de días, novedades por mes, tipos, tiempos) las
    // dibuja filtrarNovedadesUI() → renderGraficasNovedades() con la lista ya
    // filtrada, así el filtro de arriba las mueve a todas por igual.
  } catch (e) {
    wrap.innerHTML = '<div style="padding:24px;text-align:center;color:var(--danger);display:flex;align-items:center;justify-content:center;gap:6px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ' + esc(e.message) + '</div>';
    return;
  }
  filtrarNovedadesUI();
}

// Lista visible tras aplicar los filtros (mes/año/búsqueda) — el consolidado usa esta, no allNovedades
let novedadesFiltradasActual = [];

function filtrarNovedadesUI() {
  const texto = (document.getElementById('novBuscar').value || '').toLowerCase().trim();
  const mes   = document.getElementById('novFiltroMes').value;
  const anio  = document.getElementById('novFiltroAnio').value;
  const tipo  = document.getElementById('novFiltroTipo').value;

  let lista = allNovedades.slice();
  if (anio) lista = lista.filter(n => (n.FechaEvento || '').slice(0, 4) === anio);
  if (mes)  lista = lista.filter(n => (n.FechaEvento || '').slice(5, 7) === mes);
  if (tipo) lista = lista.filter(n => _tipoNovedadPrefijo(n.Codigo) === tipo);
  if (texto) lista = lista.filter(n =>
    (n.Codigo||'').toLowerCase().includes(texto) ||
    (n.Titulo||'').toLowerCase().includes(texto) ||
    (n.DescripcionProblema||'').toLowerCase().includes(texto)
  );

  novedadesFiltradasActual = lista;
  const conFiltro = !!(texto || mes || anio || tipo);
  document.getElementById('novResumen').innerHTML = conFiltro ? `${lista.length} de ${allNovedades.length}<span class="nov-largo"> informes</span>` : allNovedades.length + (allNovedades.length === 1 ? ' informe' : ' informes');
  document.getElementById('novQuitarFiltros').hidden = !conFiltro;
  if (_novVista === 'graficas') renderGraficasNovedades();

  const wrap = document.getElementById('novTablaWrap');
  if (!lista.length) {
    wrap.innerHTML = conFiltro ? _estadoVacio({ icono: 'buscar', titulo: 'No hay informes con ese filtro', detalle: 'Cambia el tipo, el mes o el año, o quita los filtros.' })
      : _estadoVacio({ icono: 'documento', titulo: 'Todavía no hay informes', detalle: 'Los que se registren aparecen aquí, del más reciente al más antiguo.' });
    return;
  }

  let htmlTexto = `<table class="tabla-datos tabla-simple nov-tabla">
    <thead><tr class="fila-cab">
      <th class="celda-cab">Código</th>
      <th class="celda-cab">Título</th>
      <th class="celda-cab">Fecha evento</th>
      <th class="celda-cab centrada">T. Recuperación</th>
      <th class="celda-cab">Registrado por</th>
      <th class="celda-cab centrada" title="PDF adjunto">PDF</th>
      <th class="celda-cab centrada"><span class="solo-lector">Acciones</span></th>
    </tr></thead><tbody id="novTbody"></tbody></table>`;

  const iconoEditar = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path></svg>';
  const iconoExportar = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';
  const iconoEliminar = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>';

  const filaNovedad = n => `<tr class="fila-borde">
      <td class="celda nov-codigo">${esc(n.Codigo)}</td>
      <td class="celda nov-nombre" title="${esc(n.Titulo)}">${esc(n.Titulo)}</td>
      <td class="celda nov-fecha">${esc(fmtFecha(n.FechaEvento))}</td>
      <td class="celda centrada nov-tiempo" title="Tiempo de recuperación"><i style="background:${_colorPorMinutos(n.TiempoTotalMin)}"></i>${esc(n.TiempoTotalMin)} min</td>
      <td class="celda nov-autor">${esc(n.ElaboradoNombre || n.Correo || '')}</td>
      <td class="celda centrada nov-adjunto${n.InformeDriveFileId ? '' : ' sin-pdf'}" title="${n.InformeDriveFileId ? 'Con PDF adjunto' : ''}">${n.InformeDriveFileId ? _icono('documento') : '—'}</td>
      <td class="celda centrada nov-acciones">
        <button aria-label="Editar ${esc(n.Codigo)}" title="Editar" class="btn btn-ghost btn-sm solo-admin" data-onclick="abrirModalNovedad(${_jsArg(n.Codigo)})">${iconoEditar}</button>
        <button aria-label="PDF del informe ${esc(n.Codigo)}" class="btn btn-ghost btn-sm" data-onclick="verInformePdf(${_jsArg(n.Codigo)})" title="Ver PDF del informe">${iconoExportar}</button>
        <button aria-label="Eliminar ${esc(n.Codigo)}" title="Eliminar" class="btn btn-ghost btn-sm solo-admin" data-onclick="eliminarNovedad(${_jsArg(n.Codigo)})" style="color:var(--danger)">${iconoEliminar}</button>
      </td>
    </tr>`;

  wrap.innerHTML = htmlTexto;
  _montarListaIncremental(document.getElementById('novTbody'), lista, filaNovedad, { tag: 'tr', cols: 7 });
}

// Qué se está viendo: la lista de informes o las gráficas. Las gráficas se
// dibujan solo al verlas (o para el informe consolidado).
let _novVista = 'informes';
function novVerVista(vista) {
  _novVista = vista;
  document.querySelectorAll('#panel-novedades [data-novvista]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.novvista === vista)));
  document.getElementById('novInformes').hidden = vista !== 'informes';
  document.getElementById('novGraficas').hidden = vista !== 'graficas';
  if (vista === 'graficas') renderGraficasNovedades();
}

function novQuitarFiltros() {
  ['novBuscar', 'novFiltroTipo', 'novFiltroMes', 'novFiltroAnio'].forEach(id => { document.getElementById(id).value = ''; });
  filtrarNovedadesUI();
}

/** El informe consolidado lleva las gráficas como imagen. Si no se están
 *  viendo, se dibujan aparte (fuera de la pantalla y sin animación, para que
 *  salgan completas) mientras `leer` las toma. */
async function _novConGraficas(leer) {
  const cont = document.getElementById('novGraficas');
  if (!cont.hidden || !(await _cargarGraficas())) return leer();
  const animacion = Chart.defaults.animation;
  cont.classList.add('nov-aparte'); cont.hidden = false; Chart.defaults.animation = false;
  try { renderGraficasNovedades(); return leer(); }
  finally { Chart.defaults.animation = animacion; cont.hidden = true; cont.classList.remove('nov-aparte'); }
}

/** Calcula minutos de diferencia entre dos momentos. Si se pasan las fechas
 *  ("YYYY-MM-DD") de cada hora, calcula sobre la fecha+hora completa (así
 *  soporta novedades que duran más de un día). Si no hay fechas, asume que
 *  ambas horas son del mismo día y solo cruza la medianoche una vez. */
function _minutosEntre(horaInicio, horaFin, fechaInicio, fechaFin) {
  if (!horaInicio || !horaFin) return '';
  if (fechaInicio && fechaFin) {
    const d1 = new Date(fechaInicio + 'T' + horaInicio);
    const d2 = new Date(fechaFin + 'T' + horaFin);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return '';
    return Math.round((d2 - d1) / 60000);
  }
  const [h1,m1] = horaInicio.split(':').map(Number);
  const [h2,m2] = horaFin.split(':').map(Number);
  if (isNaN(h1)||isNaN(m1)||isNaN(h2)||isNaN(m2)) return '';
  let mins = (h2*60+m2) - (h1*60+m1);
  if (mins < 0) mins += 24*60; // cruzó la medianoche
  return mins;
}

/** Convierte un textarea (una viñeta por línea) a <li> para el HTML del informe */
function _viñetasHtml(texto) {
  const lineas = (texto || '').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lineas.length) return '<div style="color:var(--text3);font-size:12px">— Sin información —</div>';
  return '<ul style="margin:0;padding-left:20px">' + lineas.map(l => `<li style="margin-bottom:4px">${esc(l)}</li>`).join('') + '</ul>';
}

/** Construye el bloque de campos de fecha/horas + tiempos auto-calculados,
 *  según el tipo de informe: INF-N (2 momentos) o INF-E (3 momentos).
 *  Cada momento lleva su propia fecha además de la hora, para que una
 *  novedad que dura más de un día calcule bien el tiempo transcurrido. */
function _htmlCamposTiempoNovedad(tipo, existente) {
  const hoy = _isoLocal(new Date());
  const fechaInicio = esc(existente?.FechaEvento || hoy);
  const horaInicio  = esc(existente?.HoraInicio || '');
  const fechaFin    = esc(existente?.FechaFin || existente?.FechaEvento || hoy);
  const horaFin     = esc(existente?.HoraFin || '');
  if (tipo === 'INF-E') {
    const fechaEstab = esc(existente?.FechaEstabilizacion || existente?.FechaEvento || hoy);
    const horaEstab  = esc(existente?.HoraEstabilizacion || '');
    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:6px">
        <div class="field"><label for="nov_fechaEvento">Fecha inicio de evento *</label><input id="nov_fechaEvento" type="date" value="${fechaInicio}" data-onchange="actualizarTiemposNovedad()"></div>
        <div class="field"><label for="nov_horaInicio">Hora inicio de evento *</label><input id="nov_horaInicio" type="time" value="${horaInicio}" data-onchange="actualizarTiemposNovedad()"></div>
        <div class="field"><label for="nov_fechaFin">Fecha de finalización *</label><input id="nov_fechaFin" type="date" value="${fechaFin}" data-onchange="actualizarTiemposNovedad()"></div>
        <div class="field"><label for="nov_horaFin">Hora de finalización *</label><input id="nov_horaFin" type="time" value="${horaFin}" data-onchange="actualizarTiemposNovedad()"></div>
        <div class="field"><label for="nov_fechaEstabilizacion">Fecha de estabilización *</label><input id="nov_fechaEstabilizacion" type="date" value="${fechaEstab}" data-onchange="actualizarTiemposNovedad()"></div>
        <div class="field"><label for="nov_horaEstabilizacion">Hora de estabilización *</label><input id="nov_horaEstabilizacion" type="time" value="${horaEstab}" data-onchange="actualizarTiemposNovedad()"></div>
      </div>
      <div class="grid-3" style="gap:10px;margin-bottom:14px">
        <div class="field"><label for="nov_tiempoIF">Tiempo inicio → finalización (min)</label><input id="nov_tiempoIF" type="number" readonly style="background:var(--surface2)" value="${esc(existente?.TiempoInicioFinMin||'')}"></div>
        <div class="field"><label for="nov_tiempoFE">Tiempo finalización → estabilización (min)</label><input id="nov_tiempoFE" type="number" readonly style="background:var(--surface2)" value="${esc(existente?.TiempoFinEstabilizacionMin||'')}"></div>
        <div class="field"><label for="nov_tiempoTotal">Tiempo total de recuperación (min)</label><input id="nov_tiempoTotal" type="number" readonly style="background:var(--surface2)" value="${esc(existente?.TiempoTotalMin||'')}"></div>
      </div>`;
  }
  // Tope de fecha = hoy: una novedad es un evento pasado/actual, así que
  // bloquea de raíz los años absurdos por dedazo (31212) en el calendario.
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:6px">
      <div class="field"><label for="nov_fechaEvento">Fecha inicio de evento *</label><input id="nov_fechaEvento" type="date" max="${hoy}" value="${fechaInicio}" data-onchange="actualizarTiemposNovedad()"></div>
      <div class="field"><label for="nov_horaInicio">Hora inicio de evento *</label><input id="nov_horaInicio" type="time" value="${horaInicio}" data-onchange="actualizarTiemposNovedad()"></div>
      <div class="field"><label for="nov_fechaFin">Fecha final del evento *</label><input id="nov_fechaFin" type="date" max="${hoy}" value="${fechaFin}" data-onchange="actualizarTiemposNovedad()"></div>
      <div class="field"><label for="nov_horaFin">Hora final del evento *</label><input id="nov_horaFin" type="time" value="${horaFin}" data-onchange="actualizarTiemposNovedad()"></div>
    </div>
    <div class="field" style="margin-bottom:4px;max-width:220px"><label for="nov_tiempoTotal">Tiempo total (min)</label>
      <input id="nov_tiempoTotal" type="number" readonly style="background:var(--surface2)" value="${esc(existente?.TiempoTotalMin||'')}"></div>
    <div id="nov_tiempoAviso" style="font-size:12px;color:var(--danger);margin-bottom:14px"></div>`;
}

/** Abre el modal de Nuevo Informe, o edición si se pasa un código existente.
 *  Rediseño 2026: el informe se digita con tipo (INF-OI/SA/EXT), año y número
 *  manuales, sus tiempos (inicio → fin) y el PDF real adjunto. Los campos
 *  largos (descripción, análisis, acciones, firmas, fotos) ya no van aquí. */
function abrirModalNovedad(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede agregar o editar novedades.'); return; }
  const existente = codigo ? allNovedades.find(n => n.Codigo === codigo) : null;
  const tipoInicial = existente
    ? (NOVEDADES_TIPOS.find(t => (existente.Codigo || '').startsWith(t.prefijo))?.prefijo || NOVEDADES_TIPOS[0].prefijo)
    : NOVEDADES_TIPOS[0].prefijo;
  const anioActual = new Date().getFullYear();
  const anioExistente = existente ? (existente.Anio || (existente.FechaEvento || '').slice(0, 4) || String(anioActual)) : String(anioActual);
  const numeroExistente = existente ? (existente.NumeroInforme || '') : '';
  const codigoNuevo = existente ? existente.Codigo : _codigoNovedadManual(tipoInicial, anioExistente, numeroExistente || '');

  const anios = [];
  for (let a = anioActual; a >= NOVEDADES_ANIO_MINIMO; a--) anios.push(a);

  const pdfExistente = existente && existente.InformeDriveFileId
    ? { driveFileId: existente.InformeDriveFileId, urlVer: existente.InformeUrlVer, nombre: existente.InformeArchivoNombre || 'informe.pdf' }
    : null;

  const overlay = document.createElement('div');
  overlay.id = 'modalNovedadOverlay';
  overlay.className = 'ventana-fondo';
  overlay.innerHTML = `
    <div class="ventana-caja alta" style="max-width:680px">
      <div class="cabecera-ventana">
        <span style="display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path></svg> ${existente ? 'Editar' : 'Nuevo'} Informe — <span id="nov_codigoDisplay">${esc(codigoNuevo)}</span></span>
        <button type="button" class="ventana-cerrar" aria-label="Cerrar" data-onclick="_quitarElemento('modalNovedadOverlay')">✕</button>
      </div>
      <div class="relleno-20">

        ${!existente ? `
        <div style="display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:10px;margin-bottom:14px">
          <div class="field"><label for="nov_tipoInforme">Tipo de Informe *</label>
            <select id="nov_tipoInforme" data-onchange="actualizarCodigoNovedadManual()">
              ${NOVEDADES_TIPOS.map(t => `<option value="${t.prefijo}">${esc(t.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label for="nov_anio">Año *</label>
            <select id="nov_anio" data-onchange="actualizarCodigoNovedadManual()">
              ${anios.map(a => `<option value="${a}"${a === anioActual ? ' selected' : ''}>${a}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label for="nov_numero">N.º de informe *</label>
            <input id="nov_numero" type="number" min="1" placeholder="Ej: 5" data-oninput="actualizarCodigoNovedadManual()"></div>
        </div>` : `
        <div style="font-size:12px;color:var(--text3);margin-bottom:14px">
          Tipo: <b>${esc(tipoInicial)}</b> · Año: <b>${esc(anioExistente)}</b> · N.º: <b>${esc(numeroExistente || '—')}</b>
          <input type="hidden" id="nov_tipoInforme" value="${esc(tipoInicial)}">
          <input type="hidden" id="nov_anio" value="${esc(anioExistente)}">
          <input type="hidden" id="nov_numero" value="${esc(numeroExistente)}">
        </div>`}

        <div class="field" style="margin-bottom:12px"><label for="nov_titulo">Título del informe *</label>
          <input id="nov_titulo" placeholder="Ej: Caída de presión sistema de alta presión" value="${esc(existente?.Titulo||'')}"></div>

        <div id="nov_camposTiempoWrap">${_htmlCamposTiempoNovedad(tipoInicial, existente)}</div>

        <div style="border-top:1px solid var(--border);padding-top:14px;margin-bottom:14px">
          <div style="font-weight:700;color:var(--brand);margin-bottom:8px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg> Informe en PDF</div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:10px">Adjunta el PDF del informe (opcional). Es el archivo que se abrirá al dar "ver".</div>
          <label style="display:inline-flex;align-items:center;gap:6px;background:var(--brand-fondo);color:white;padding:8px 16px;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer">
            <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="stroke:white"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg> Elegir PDF
            <input type="file" accept="application/pdf" style="display:none" data-onchange="seleccionarPdfNovedad(this)">
          </label>
          <div id="nov_pdf_nombre" style="font-size:12px;color:var(--text2);margin-top:8px">${pdfExistente ? _icono('documento') + ' ' + esc(pdfExistente.nombre) + ' (ya adjunto)' : 'Ningún archivo seleccionado.'}</div>
        </div>

        <div id="nov_msg" style="font-size:12px;color:var(--danger);margin-bottom:10px"></div>
        <button class="btn btn-primary" style="width:100%" data-onclick="guardarNovedad()"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> Guardar Informe</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
  overlay._codigoActual = codigoNuevo;
  overlay._tipoActual = tipoInicial;
  overlay._esEdicion = !!existente;
  overlay._pdfPendiente = null;               // File nuevo elegido en esta sesión
  overlay._pdfExistente = pdfExistente;        // el que ya tenía (se conserva si no se cambia)
}

/** Al cambiar tipo, año o número, rearma el código PREFIJO-AÑO-NÚMERO que se
 *  muestra en el encabezado. Los tres tipos usan el mismo bloque de tiempos
 *  (inicio → fin), así que no hay que reconstruirlo. */
function actualizarCodigoNovedadManual() {
  const overlay = document.getElementById('modalNovedadOverlay');
  if (!overlay) return;
  const tipo = document.getElementById('nov_tipoInforme').value;
  const anio = document.getElementById('nov_anio').value;
  const numero = document.getElementById('nov_numero').value;
  const nuevoCodigo = _codigoNovedadManual(tipo, anio, numero || '');
  overlay._codigoActual = nuevoCodigo;
  overlay._tipoActual = tipo;
  document.getElementById('nov_codigoDisplay').textContent = nuevoCodigo;
}

/** Muestra el nombre del PDF elegido y lo deja pendiente de subir al guardar. */
function seleccionarPdfNovedad(inputEl) {
  const overlay = document.getElementById('modalNovedadOverlay');
  const file = inputEl.files && inputEl.files[0];
  const lbl = document.getElementById('nov_pdf_nombre');
  if (!file) return;
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || '')) {
    lbl.innerHTML = '<span style="color:var(--danger)">El archivo debe ser un PDF.</span>';
    inputEl.value = '';
    return;
  }
  // Tope prudente: el PDF viaja en base64 (≈+33%) al Apps Script. 12 MB de
  // archivo real es ya un informe muy pesado; por encima conviene comprimirlo.
  if (file.size > 12 * 1024 * 1024) {
    lbl.innerHTML = '<span style="color:var(--danger)">El PDF supera 12 MB. Comprímelo antes de subirlo.</span>';
    inputEl.value = '';
    return;
  }
  overlay._pdfPendiente = file;
  lbl.innerHTML = _icono('documento') + ' ' + esc(file.name || 'informe.pdf') + ' (' + Math.round(file.size / 1024) + ' KB)';
}

/** Sube el PDF de un informe al Drive de la sede (mismo Apps Script que las
 *  fotos) y devuelve su referencia. */
async function subirInformePdfNovedad(file, codigo) {
  const base64 = await _archivoABase64(file);
  const nombreArchivo = codigo + '_' + Date.now() + '_' + (file.name || 'informe.pdf');
  // Se usa el MISMO tipo que las fotos ('novedad'): es el que el Apps Script
  // de la sede sabe manejar (guarda el archivo en Drive y devuelve su id/enlace).
  // El mimeType 'application/pdf' hace que quede como PDF.
  const resp = await _postScriptFotos({
    accion: 'subirFoto',
    tipo: 'novedad',
    codigo,
    nombreArchivo,
    mimeType: 'application/pdf',
    base64,
    titulo: 'Informe ' + codigo,
    descripcion: '',
    subidoPor: currentUser?.email || 'Usuario',
    correo: currentUser?.email || ''
  });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.mensaje || 'Error al subir el PDF');
  const driveFileId = data.driveFileId || '';
  // Enlace de vista: el que devuelva el script o, si no, se arma con el id.
  const urlVer = data.urlVer || (driveFileId ? 'https://drive.google.com/file/d/' + driveFileId + '/view' : '');
  if (!driveFileId && !urlVer) throw new Error('el servidor no devolvió el enlace del archivo');
  return { driveFileId, urlVer, nombre: file.name || 'informe.pdf' };
}

/** Convierte un base64 (sin el prefijo data:) en un Blob del tipo dado. */
function _base64ABlob(base64, mime) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/pdf' });
}

/** Abre el PDF adjunto de un informe. El Apps Script de la sede no entrega un
 *  enlace visible sino el archivo en base64 (igual que las fotos), así que se
 *  pide por su id, se arma el PDF y se abre. Se abre la pestaña ANTES del
 *  await para que el navegador no la bloquee como pop-up. */
async function verInformePdf(codigo) {
  const n = allNovedades.find(x => x.Codigo === codigo);
  const id = n && n.InformeDriveFileId;
  if (!id) {
    alert('Este informe no tiene un PDF adjunto. Ábrelo con "editar" y sube el archivo.');
    return;
  }
  const win = window.open('', '_blank');
  try {
    // Primero por el proxy, como las fotos; si no está, por el Apps Script.
    let blob = null;
    if (_fotosProxyDisponible()) {
      try {
        blob = await _archivoDesdeProxy(id);
        if (!/pdf/i.test(blob.type)) blob = new Blob([blob], { type: 'application/pdf' });
      } catch (e) { _fotosProxyFallo(); blob = null; }
    }
    if (!blob) {
      let resp = await fetch(await _urlScriptFotos({ id }));
      let data = await resp.json();
      if (data.paseInvalido) { resp = await fetch(await _urlScriptFotos({ id }, true)); data = await resp.json(); }
      if (!data.ok || !data.base64) throw new Error(data.mensaje || 'no se pudo obtener el archivo');
      blob = _base64ABlob(data.base64, data.mimeType || 'application/pdf');
    }
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url; else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    if (win) { try { win.close(); } catch (_) { /* la ventana ya se cerró */ } }
    alert('No se pudo abrir el PDF: ' + e.message);
  }
}

/** Recalcula los tiempos auto-calculados (siempre de solo lectura) según el
 *  tipo de informe: INF-N → 1 total; INF-E → 2 intervalos + el total. */
function actualizarTiemposNovedad() {
  const overlay = document.getElementById('modalNovedadOverlay');
  const tipo = overlay?._tipoActual || 'INF-N';
  const fechaIni = document.getElementById('nov_fechaEvento')?.value || '';
  const ini = document.getElementById('nov_horaInicio')?.value || '';
  const fechaFin = document.getElementById('nov_fechaFin')?.value || '';
  const fin = document.getElementById('nov_horaFin')?.value || '';
  if (tipo === 'INF-E') {
    const fechaEstab = document.getElementById('nov_fechaEstabilizacion')?.value || '';
    const estab = document.getElementById('nov_horaEstabilizacion')?.value || '';
    const tIF = _minutosEntre(ini, fin, fechaIni, fechaFin);
    const tFE = _minutosEntre(fin, estab, fechaFin, fechaEstab);
    const total = _minutosEntre(ini, estab, fechaIni, fechaEstab);
    document.getElementById('nov_tiempoIF').value = tIF;
    document.getElementById('nov_tiempoFE').value = tFE;
    document.getElementById('nov_tiempoTotal').value = total;
  } else {
    const mins = _minutosEntre(ini, fin, fechaIni, fechaFin);
    document.getElementById('nov_tiempoTotal').value = mins === '' || mins < 0 ? '' : mins;
    // Aviso claro en vez de dejar el tiempo en blanco sin explicación: pasa
    // sobre todo con un dedazo en el año de la fecha (ej. 31212), que hace la
    // fecha inválida, o cuando la fecha/hora final quedó antes que la inicial.
    const aviso = document.getElementById('nov_tiempoAviso');
    if (aviso) {
      if (ini && fin && fechaIni && fechaFin && mins === '') {
        aviso.textContent = 'Revisa las fechas: alguna no es válida (¿el año quedó mal escrito?).';
      } else if (mins !== '' && mins < 0) {
        aviso.textContent = 'La fecha/hora final es anterior a la inicial.';
      } else {
        aviso.textContent = '';
      }
    }
  }
}

async function guardarNovedad() {
  const overlay = document.getElementById('modalNovedadOverlay');
  const esEdicion = overlay._esEdicion;
  const existente = esEdicion ? allNovedades.find(n => n.Codigo === overlay._codigoActual) : null;
  const msg = document.getElementById('nov_msg');

  const tipo = document.getElementById('nov_tipoInforme').value;
  const anio = document.getElementById('nov_anio').value;
  const numero = document.getElementById('nov_numero').value.trim();
  const titulo = document.getElementById('nov_titulo').value.trim();
  const fechaEvento = document.getElementById('nov_fechaEvento').value;
  const horaInicio = document.getElementById('nov_horaInicio').value;
  const fechaFin = document.getElementById('nov_fechaFin').value;
  const horaFin = document.getElementById('nov_horaFin').value;
  const tiempoTotal = document.getElementById('nov_tiempoTotal').value;

  msg.style.color = 'var(--danger)';
  if (!esEdicion && (!tipo || !anio || !numero)) {
    msg.textContent = 'Elige el tipo, el año y escribe el número del informe.'; return;
  }
  if (!titulo || !fechaEvento || !horaInicio || !fechaFin || !horaFin || tiempoTotal === '') {
    msg.textContent = 'Completa el título y las fechas/horas de inicio y fin (*).'; return;
  }

  const codigo = esEdicion ? overlay._codigoActual : _codigoNovedadManual(tipo, anio, numero);
  if (!esEdicion && allNovedades.some(n => n.Codigo === codigo && n.Estado !== 'Eliminada')) {
    msg.textContent = 'Ya existe un informe con el código ' + codigo + '. Cambia el número o el año.'; return;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  try {
    // Si se eligió un PDF nuevo se sube; si no, se conserva el que ya tenía.
    // Que el PDF falle NO debe impedir guardar el informe (los tiempos son lo
    // importante): si no sube, se guarda sin él y se avisa para reintentar.
    let pdfRef = overlay._pdfExistente;
    let avisoPdf = '';
    if (overlay._pdfPendiente) {
      msg.textContent = 'Subiendo el PDF del informe...';
      try {
        pdfRef = await subirInformePdfNovedad(overlay._pdfPendiente, codigo);
      } catch (ePdf) {
        avisoPdf = 'El informe se guardó, pero el PDF no se pudo subir (' + ePdf.message + '). Vuelve a abrirlo con "editar" para adjuntarlo.';
      }
    }

    // Se escribe según los encabezados REALES de la hoja (asegurarHoja solo
    // agrega los que falten, al final), no según el orden de NOVEDADES_COLS.
    const colsHoja = await asegurarHoja(SH.novedades, NOVEDADES_COLS);

    // Se parte de lo que ya había (al editar un informe viejo no se borran sus
    // campos de texto) y se sobreescriben solo los que maneja este formulario.
    const fila = {};
    colsHoja.forEach(c => { fila[c] = existente ? (existente[c] ?? '') : ''; });
    Object.assign(fila, {
      Codigo: codigo, Titulo: titulo,
      FechaEvento: fechaEvento, HoraInicio: horaInicio, HoraFin: horaFin, FechaFin: fechaFin,
      TiempoTotalMin: tiempoTotal,
      Anio: anio, NumeroInforme: numero || fila.NumeroInforme || '',
      InformeDriveFileId: pdfRef?.driveFileId || '',
      InformeUrlVer: pdfRef?.urlVer || '',
      InformeArchivoNombre: pdfRef?.nombre || '',
      Estado: 'Activa',
    });
    if (!existente) {
      fila.Correo = currentUser?.email || '';
      fila.FechaRegistro = new Date().toISOString();
    }
    const valores = colsHoja.map(c => fila[c] ?? '');

    if (esEdicion) {
      const colFin = numToCol(colsHoja.length - 1);
      await sheetsRequest('UPDATE', SH.novedades + '!A' + existente._row + ':' + colFin + existente._row, [valores]);
    } else {
      await appendHoja(SH.novedades, [valores]);
    }

    document.getElementById('modalNovedadOverlay').remove();
    await inicializarPanelNovedades();
    if (avisoPdf) alert(avisoPdf);
  } catch (e) {
    msg.style.color = 'var(--danger)';
    msg.textContent = 'Error al guardar: ' + e.message;
  }
}

async function eliminarNovedad(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar novedades.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este informe de novedad?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar informe', peligro: true }))) return;
  const fila = allNovedades.find(n => n.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.novedades, NOVEDADES_COLS);
    await _marcarFilaEliminada(SH.novedades, colsHoja, fila);
    await inicializarPanelNovedades();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

/** Gráfica de barras: cuántas novedades cayeron en cada mes del año
 *  (Ene–Dic), sobre la lista YA filtrada, para ver en qué mes se presentan
 *  más. Cuando el filtro es "Todos los años", agrupa por mes de todos los
 *  años juntos (así se ve el mes que históricamente tiene más); con un año
 *  puesto, muestra ese año. Se excluye INF-E (Energía). */
function renderGraficaNovedadesPorMes() {
  const canvas = document.getElementById('chartNovPorMes');
  if (!canvas || !_graficasListas(renderGraficaNovedadesPorMes)) return;
  const resumen = document.getElementById('novPorMesResumen');
  const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const conteo = new Array(12).fill(0);
  novedadesFiltradasActual
    .filter(n => n.FechaEvento && _tipoNovedadPrefijo(n.Codigo) !== 'INF-E')
    .forEach(n => {
      const mm = parseInt((n.FechaEvento || '').slice(5, 7), 10);
      if (mm >= 1 && mm <= 12) conteo[mm - 1]++;
    });

  // El mes (o meses) con más novedades se pinta más fuerte para que resalte.
  const maxVal = Math.max(0, ...conteo);
  const colores = conteo.map(v => (v > 0 && v === maxVal) ? '#b45309' : '#2563eb');

  if (window._chartNovPorMes) { window._chartNovPorMes.destroy(); window._chartNovPorMes = null; }
  window._chartNovPorMes = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: { labels: MESES, datasets: [{ label: 'Novedades', data: conteo, backgroundColor: colores, borderRadius: 5 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: ctx => ' ' + ctx.raw + ' novedad(es)' } } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Novedades' } } },
    },
  });

  if (resumen) {
    const total = conteo.reduce((a, b) => a + b, 0);
    if (!total) { resumen.textContent = 'Sin novedades para el filtro seleccionado.'; }
    else {
      const nombresPico = MESES.filter((_, i) => conteo[i] === maxVal);
      resumen.innerHTML = `Total: <b>${total}</b> · Mes con más novedades: <b>${nombresPico.join(', ')}</b> (${maxVal})`;
    }
  }
}

/* ── Gráficas del dashboard: SOLO tiempos (dona + barras) ── */
function renderGraficasNovedades() {
  // Chart.js se pide la primera vez (ver _graficasListas); si no cargó, no
  // se dibujan gráficas — pero el resto del panel (tablas, totales) sí tiene
  // que seguir funcionando.
  if (!_graficasListas(renderGraficasNovedades)) return;
  // Estas dos siguen el mismo filtro que el resto del dashboard.
  renderGraficaRachaDiasSinNovedades().catch(() => {});
  renderGraficaNovedadesPorMes();
  function destroyChart(key) { if (window[key]) { window[key].destroy(); window[key] = null; } }
  function makeChart(id, key, cfg) {
    destroyChart(key);
    const ctx = document.getElementById(id);
    if (!ctx) return;
    window[key] = new Chart(ctx.getContext('2d'), cfg);
  }

  // ── Comparativo por tipo: los tres tipos nuevos (INF-OI/SA/EXT) y, si hay,
  //    los históricos (INF-N/INF-E). Se arma dinámico para no volver a quedar
  //    amarrado a dos tipos fijos. ──
  const totalTipo = novedadesFiltradasActual.length;
  const defsTipo = NOVEDADES_TIPOS.map(t => ({ prefijo: t.prefijo, label: t.label, color: t.color }));
  [['INF-N', '#6b7280'], ['INF-E', '#9ca3af']].forEach(([pre, color]) => {
    if (novedadesFiltradasActual.some(n => _tipoNovedadPrefijo(n.Codigo) === pre))
      defsTipo.push({ prefijo: pre, label: pre + ' (histórico)', color });
  });
  const conteoTipo = defsTipo.map(d => novedadesFiltradasActual.filter(n => _tipoNovedadPrefijo(n.Codigo) === d.prefijo).length);
  const labelsTipo = defsTipo.map(d => d.label);
  const coloresTipo = defsTipo.map(d => d.color);
  makeChart('chartNovTipoBarras', '_chartNovTipoBarras', {
    type: 'bar',
    data: { labels: labelsTipo, datasets: [{ label: 'Cantidad', data: conteoTipo, backgroundColor: coloresTipo, borderRadius: 5 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
  makeChart('chartNovTipoDona', '_chartNovTipoDona', {
    type: 'doughnut',
    data: { labels: labelsTipo, datasets: [{ data: conteoTipo, backgroundColor: coloresTipo }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false },
      tooltip: { callbacks: { label: (ctx) => {
        const pct = totalTipo ? Math.round(ctx.parsed / totalTipo * 100) : 0;
        return ctx.label + ': ' + ctx.parsed + ' (' + pct + '%)';
      } } } } }
  });
  const leyendaTipoDiv = document.getElementById('novLeyendaTipo');
  if (leyendaTipoDiv) {
    leyendaTipoDiv.innerHTML = '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:14px;margin-top:10px">' +
      defsTipo.map((d, i) => {
        const pct = totalTipo ? Math.round(conteoTipo[i] / totalTipo * 100) : 0;
        return `<div style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text)">
          <span style="width:16px;height:10px;background:${d.color};border-radius:2px;display:inline-block"></span>
          <span>${esc(d.label)}: ${conteoTipo[i]} (${pct}%)</span></div>`;
      }).join('') + '</div>';
  }

  // ── Tiempo de recuperación por tipo: una mini-gráfica por cada tipo que tenga
  //    informes. Los tiempos que se digitan (TiempoTotalMin) son los que se
  //    grafican, coloreados por su rango. Las gráficas se crean dinámicas, así
  //    que se destruyen a mano en cada render. ──
  if (Array.isArray(window._novChartsPorTipo)) window._novChartsPorTipo.forEach(c => { try { c.destroy(); } catch (_) { /* la gráfica ya no está en pantalla */ } });
  window._novChartsPorTipo = [];
  const wrapPorTipo = document.getElementById('novTiemposPorTipoWrap');
  if (wrapPorTipo) {
    const conDatos = defsTipo.filter((d, i) => conteoTipo[i] > 0);
    if (!conDatos.length) {
      wrapPorTipo.innerHTML = '<div style="color:var(--text3);font-size:13px;text-align:center;padding:20px 0">No hay informes en el filtro actual.</div>';
    } else {
      wrapPorTipo.innerHTML = '';
      conDatos.forEach((d, k) => {
        const informes = novedadesFiltradasActual
          .filter(n => _tipoNovedadPrefijo(n.Codigo) === d.prefijo)
          .sort((a, b) => (a.FechaEvento || '').localeCompare(b.FechaEvento || ''));
        const totalMin = informes.reduce((s, n) => s + (Number(n.TiempoTotalMin) || 0), 0);
        const cid = 'chartNovTiempoTipo_' + k;
        const card = document.createElement('div');
        card.innerHTML = `<div style="font-size:13px;font-weight:700;color:${d.color};text-align:center;margin-bottom:6px">${esc(d.label)}</div>
          <div style="position:relative;height:230px"><canvas id="${cid}"></canvas></div>
          <div style="text-align:center;font-size:12px;font-weight:700;color:var(--brand);margin-top:6px">Tiempo total: ${totalMin} min</div>`;
        wrapPorTipo.appendChild(card);
        const ctx = document.getElementById(cid);
        if (ctx) window._novChartsPorTipo.push(new Chart(ctx.getContext('2d'), {
          type: 'bar',
          data: { labels: informes.map(n => n.Codigo), datasets: [{ label: 'Minutos',
            data: informes.map(n => Number(n.TiempoTotalMin) || 0),
            backgroundColor: informes.map(n => _colorPorMinutos(n.TiempoTotalMin)), borderRadius: 5 }] },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
        }));
      });
    }
  }

  // Dona: distribución de novedades por rango de tiempo de recuperación
  const conteoRangos = RANGOS_NOVEDAD.map(r => 0);
  novedadesFiltradasActual.forEach(n => {
    const idx = RANGOS_NOVEDAD.indexOf(_rangoPorMinutos(n.TiempoTotalMin));
    conteoRangos[idx]++;
  });
  makeChart('chartNovTiemposDona', '_chartNovTiemposDona', {
    type: 'doughnut',
    data: { labels: RANGOS_NOVEDAD.map(r => r.nombre), datasets: [{ data: conteoRangos,
      backgroundColor: RANGOS_NOVEDAD.map(r => r.color) }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });
  const leyendaDiv = document.getElementById('novLeyendaRangos');
  if (leyendaDiv) leyendaDiv.innerHTML = _leyendaRangosHtml();

  // Barras: tiempo de recuperación por informe (código), coloreadas por su propio rango
  const ordenadas = novedadesFiltradasActual.slice().sort((a,b)=>(a.FechaEvento||'').localeCompare(b.FechaEvento||''));
  makeChart('chartNovTiemposBarras', '_chartNovTiemposBarras', {
    type: 'bar',
    data: { labels: ordenadas.map(n => n.Codigo), datasets: [{ label: 'Minutos',
      data: ordenadas.map(n => Number(n.TiempoTotalMin) || 0),
      backgroundColor: ordenadas.map(n => _colorPorMinutos(n.TiempoTotalMin)), borderRadius: 5 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
}

/* ── Construye el HTML de un informe individual (mismo orden que el PDF de referencia) ── */
async function _construirHtmlInformeNovedad(n, incluirEncabezadoMarca) {
  let htmlTexto = '';
  if (incluirEncabezadoMarca) {
    htmlTexto += _encabezadoPdfHtml('Informe de Novedad', n.Codigo);
  }
  htmlTexto += `
    <h1 style="color:var(--brand);font-size:18px;text-align:center;margin-bottom:18px">${esc(n.Titulo)}</h1>
    <div style="margin-bottom:14px;font-size:13px;text-align:center">
      ${n.Codigo.startsWith('INF-E') ? `
      <b>Inicio de evento:</b> ${esc(n.FechaEvento)} ${esc(n.HoraInicio)}
      &nbsp;·&nbsp; <b>Finalización:</b> ${esc(n.FechaFin || n.FechaEvento)} ${esc(n.HoraFin)}
      &nbsp;·&nbsp; <b>Estabilización:</b> ${esc(n.FechaEstabilizacion || n.FechaEvento)} ${esc(n.HoraEstabilizacion)}
      <br><b>Tiempo inicio → finalización:</b> ${esc(n.TiempoInicioFinMin)} min
      &nbsp;·&nbsp; <b>Tiempo finalización → estabilización:</b> ${esc(n.TiempoFinEstabilizacionMin)} min
      &nbsp;·&nbsp; <b>Tiempo total:</b> ${esc(n.TiempoTotalMin)} min` : `
      <b>Inicio de evento:</b> ${esc(n.FechaEvento)} ${esc(n.HoraInicio)}
      &nbsp;·&nbsp; <b>Final del evento:</b> ${esc(n.FechaFin || n.FechaEvento)} ${esc(n.HoraFin)}
      <br><b>Tiempo total:</b> ${esc(n.TiempoTotalMin)} min`}
    </div>

    <h3 class="novedad-section-title">Descripción del problema</h3>
    <div style="font-size:13px;line-height:1.6;text-align:justify">${esc(n.DescripcionProblema).replace(/\n/g,'<br>')}</div>

    ${n.AnalisisEvento ? `<h3 class="novedad-section-title">Análisis del evento</h3>
    <div style="font-size:13px;line-height:1.6;text-align:justify">${esc(n.AnalisisEvento).replace(/\n/g,'<br>')}</div>` : ''}

    ${n.Consecuencias ? `<h3 class="novedad-section-title">Consecuencias del evento</h3>
    ${_viñetasHtml(n.Consecuencias)}` : ''}

    ${n.AccionesEjecutadas ? `<h3 class="novedad-section-title">Acciones ejecutadas durante la contingencia</h3>
    ${_viñetasHtml(n.AccionesEjecutadas)}` : ''}`;

  if (n.fotos && n.fotos.length) {
    // Sin salto de página forzado: el contenido fluye natural y no deja huecos en blanco.
    htmlTexto += `<h3 class="novedad-section-title">Evidencias gráficas del evento</h3>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:18px;margin-bottom:6px">`;
    for (const f of n.fotos) {
      // Se sirve vía el Apps Script de fotos: no depende del token de quien genera
      // el informe, así que nunca queda en blanco por temas de sesión/permisos.
      const dataUrl = await _obtenerDataUrlFoto(f.driveFileId);
      htmlTexto += `<div style="width:300px;text-align:center;page-break-inside:avoid">
        <div style="width:100%;height:280px;border:1px solid #ccc;border-radius:6px;background:var(--surface);display:flex;align-items:center;justify-content:center;overflow:hidden">
          ${dataUrl
            ? `<img src="${dataUrl}" style="max-width:100%;max-height:100%;object-fit:contain">`
            : `<span style="font-size:11px;color:var(--danger);display:inline-flex;align-items:center;gap:4px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No se pudo cargar esta foto${_htmlMotivoFotoFallida(f.driveFileId)}</span>`}
        </div>
        <div style="font-weight:700;font-size:12px;margin-top:6px;color:var(--brand)">${esc(f.titulo)}</div>
        ${f.descripcion ? `<div style="font-size:11px;color:var(--text2);margin-top:2px">${esc(f.descripcion)}</div>` : ''}
      </div>`;
    }
    htmlTexto += `</div>`;
  }

  htmlTexto += `
    ${n.AccionesCorrectivas ? `<h3 class="novedad-section-title">Acciones correctivas</h3>
    ${_viñetasHtml(n.AccionesCorrectivas)}` : ''}

    ${n.AccionesMejora ? `<h3 class="novedad-section-title">Acciones de mejora</h3>
    ${_viñetasHtml(n.AccionesMejora)}` : ''}

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:30px;font-size:12px;color:var(--text);page-break-inside:avoid">
      <div style="color:var(--text);text-align:center">
        <div style="border-top:1px solid #333;padding-top:4px;color:var(--text)"><b>Elaborado:</b></div>
        ${n.ElaboradoNombre ? `<div style="color:var(--text)">${esc(n.ElaboradoNombre)}</div>` : ''}
        ${n.ElaboradoCargo  ? `<div style="color:var(--text)">${esc(n.ElaboradoCargo)}</div>`  : ''}
        ${n.ElaboradoTel    ? `<div style="color:var(--text)">${esc(n.ElaboradoTel)}</div>`    : ''}
        ${!n.ElaboradoNombre && !n.ElaboradoCargo && !n.ElaboradoTel ? '<div style="color:var(--text3);font-style:italic">— Sin datos —</div>' : ''}
      </div>
      <div style="color:var(--text);text-align:center">
        <div style="border-top:1px solid #333;padding-top:4px;color:var(--text)"><b>Revisado:</b></div>
        ${n.RevisadoNombre ? `<div style="color:var(--text)">${esc(n.RevisadoNombre)}</div>` : ''}
        ${n.RevisadoCargo  ? `<div style="color:var(--text)">${esc(n.RevisadoCargo)}</div>`  : ''}
        ${n.RevisadoTel    ? `<div style="color:var(--text)">${esc(n.RevisadoTel)}</div>`    : ''}
        ${!n.RevisadoNombre && !n.RevisadoCargo && !n.RevisadoTel ? '<div style="color:var(--text3);font-style:italic">— Sin datos —</div>' : ''}
      </div>
    </div>`;

  return htmlTexto;
}

/** Exporta UN solo informe en PDF, igual a la estructura del documento de referencia */
/** Genera 2 mini-gráficas (dona + barras) con los tiempos de ESTE informe únicamente:
 *  tiempo de detección (evento→inicio), tiempo de resolución (inicio→estabilización) y total. */
/** Rangos de tiempo de recuperación, con nombre y color (de mejor a peor). */
const RANGOS_NOVEDAD = [
  { max: 12,       nombre: 'Restablecimiento Rápido', color: '#22c55e' }, // verde
  { max: 30,       nombre: 'Restablecimiento Medio',  color: '#eab308' }, // amarillo
  { max: Infinity, nombre: 'Crítico',                 color: '#dc2626' }, // rojo
];

/** Devuelve el rango (nombre + color) al que pertenece una cantidad de minutos */
function _rangoPorMinutos(min) {
  const m = Number(min) || 0;
  return RANGOS_NOVEDAD.find(r => m <= r.max) || RANGOS_NOVEDAD[RANGOS_NOVEDAD.length - 1];
}

/** Devuelve solo el color (compatibilidad con el resto del código) */
function _colorPorMinutos(min) {
  return _rangoPorMinutos(min).color;
}

/** Genera la fila de leyenda HTML con todos los rangos (igual al estilo solicitado) */
function _leyendaRangosHtml() {
  return `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:14px;margin-top:10px">
    ${RANGOS_NOVEDAD.map((r, i) => `
      <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text)">
        <span style="width:16px;height:10px;background:${r.color};border-radius:2px;display:inline-block"></span>
        <span>${esc(r.nombre)} ${r.max === Infinity ? `(mayor de ${RANGOS_NOVEDAD[i-1].max} min)` : `(≤ ${r.max} min)`}</span>
      </div>`).join('')}
  </div>`;
}

/** Exporta el consolidado: dashboard de tiempos + todos los informes completos */
async function generarInformeConsolidado() {
  const cont = document.getElementById('novedadesInformeImprimible');
  const png = id => document.getElementById(id)?.toDataURL('image/png') || '';
  const { imgDona, imgBarras, imgTipoBarras, imgTipoDona, tarjetasTipo } = await _novConGraficas(() => ({
    imgDona: png('chartNovTiemposDona'), imgBarras: png('chartNovTiemposBarras'), imgTipoBarras: png('chartNovTipoBarras'), imgTipoDona: png('chartNovTipoDona'),
    // Una tarjeta por cada tipo con datos (se leen del dashboard ya dibujado).
    tarjetasTipo: Array.from(document.getElementById('novTiemposPorTipoWrap')?.children || []).map(card => {
      const canvas = card.querySelector('canvas');
      const divs = card.querySelectorAll(':scope > div');
      return { img: canvas ? canvas.toDataURL('image/png') : '', titulo: divs[0]?.textContent || '', total: divs[divs.length - 1]?.textContent || '' };
    }).filter(t => t.img),
  }));

  const mesNombres = { '01':'Enero','02':'Febrero','03':'Marzo','04':'Abril','05':'Mayo','06':'Junio',
    '07':'Julio','08':'Agosto','09':'Septiembre','10':'Octubre','11':'Noviembre','12':'Diciembre' };
  const mesSel  = document.getElementById('novFiltroMes').value;
  const anioSel = document.getElementById('novFiltroAnio').value;
  const etiquetaFiltro = [mesSel ? mesNombres[mesSel] : '', anioSel].filter(Boolean).join(' de ') || 'Todos los periodos';

  let htmlTexto = `
    ${_encabezadoPdfHtml('Informes de Novedades Operativas de Planta',
      OPERACIONES[operacionActual].nombre + ' · Generado el ' + new Date().toLocaleDateString('es-CO') +
      ' · Periodo: ' + etiquetaFiltro + ' · ' + novedadesFiltradasActual.length + ' informe(s)')}

    <h2 style="color:var(--brand);font-size:16px;margin:18px 0 10px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg> Comparativo por Tipo de Informe</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:6px">
      <div style="text-align:center"><div style="font-size:13px;font-weight:700;margin-bottom:8px">Cantidad por Tipo</div><img src="${imgTipoBarras}" style="width:100%;height:auto"></div>
      <div style="text-align:center"><div style="font-size:13px;font-weight:700;margin-bottom:8px">Porcentaje por Tipo</div><img src="${imgTipoDona}" style="width:100%;height:auto"></div>
    </div>
    ${document.getElementById('novLeyendaTipo')?.innerHTML || ''}

    <h2 style="color:var(--brand);font-size:16px;margin:18px 0 10px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Tiempo de Recuperación por Tipo de Informe</h2>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-bottom:6px">
      ${tarjetasTipo.map(t => `<div style="text-align:center">
        <div style="font-size:13px;font-weight:700;margin-bottom:8px">${esc(t.titulo)}</div>
        <img src="${t.img}" style="width:100%;height:auto">
        <div style="font-size:12px;font-weight:700;color:var(--brand);margin-top:6px">${esc(t.total)}</div></div>`).join('')}
    </div>
    <div style="page-break-after:always"></div>

    <h2 style="color:var(--brand);font-size:16px;margin:18px 0 10px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Dashboard de Tiempos</h2>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:6px">
      <div style="text-align:center"><div style="font-size:13px;font-weight:700;margin-bottom:8px">Distribución de Tiempos de Recuperación</div><img src="${imgDona}" style="width:100%;height:auto"></div>
      <div style="text-align:center"><div style="font-size:13px;font-weight:700;margin-bottom:8px">Tiempo de Recuperación por Informe</div><img src="${imgBarras}" style="width:100%;height:auto"></div>
    </div>
    ${_leyendaRangosHtml()}
    <div style="page-break-after:always"></div>`;

  let primero = true;
  for (const n of novedadesFiltradasActual) {
    htmlTexto += `<div style="${primero ? '' : 'page-break-before:always;'}padding-top:10px">` + await _construirHtmlInformeNovedad(n, true) + `</div>`;
    primero = false;
  }

  cont.innerHTML = htmlTexto;
  document.body.classList.add('imprimiendo-novedades');
  setTimeout(() => {
    window.print();
    setTimeout(() => document.body.classList.remove('imprimiendo-novedades'), 500);
  }, 200);
}
