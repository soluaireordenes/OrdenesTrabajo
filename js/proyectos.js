// Proyectos (flujo de caja y avance).
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════════════════════════════
   PROYECTOS — seguimiento gerencial de obra (flujo de caja + avance)

   Esta sección NO vive en la hoja de la sede: tiene su propio archivo de
   Google Sheets, porque un proyecto es de la empresa, no de una planta.
   Por eso aquí no se usa GOOGLE_CONFIG.spreadsheetId (que apunta a la sede
   activa) sino PROY_SPREADSHEET_ID, y se reutilizan los helpers genéricos
   que ya reciben el id de forma explícita (_invGet / _invAppend /
   _invAsegurarHoja), los mismos que usa Inventario.
══════════════════════════════════════════════════════════════════════ */

const PROY_SPREADSHEET_ID = '1rICqEwDTOjA8cxFIEa7m5rIw0gs2fd7CB682dRUj0nk';

const PROY_SH = {
  proyectos: 'Proyectos',
  alcances:  'ProyectosAlcances',
  pagos:     'ProyectosPagos',
  avances:   'ProyectosAvances',
};

// Una fila de pago es (fecha × alcance): un desembolso del 16-sep que cubre
// tres frentes son tres filas. Así el calendario (agrupado por fecha) y el
// desglose por alcance salen del mismo dato, sin duplicarlo ni desincronizarse.
const PROY_COLS = {
  [PROY_SH.proyectos]: ['Codigo', 'Nombre', 'Cliente', 'Ubicacion', 'FechaInicio', 'FechaFin', 'Estado', 'Moneda', 'Notas'],
  [PROY_SH.alcances]:  ['Codigo', 'Proyecto', 'Alcance', 'ValorContrato', 'HorasProgramadas', 'FechaInicio', 'FechaFin', 'Orden'],
  [PROY_SH.pagos]:     ['Codigo', 'Proyecto', 'Fecha', 'Alcance', 'Monto', 'PctAlcance', 'Estado', 'Nota', 'Usuario', 'FechaRegistro'],
  [PROY_SH.avances]:   ['Codigo', 'Proyecto', 'FechaCorte', 'Alcance', 'PctAvance', 'Observacion', 'Usuario', 'FechaRegistro'],
};

let proyDatos      = { proyectos: [], alcances: [], pagos: [], avances: [] };
let proyHojaIds    = {};        // nombre de pestaña → sheetId numérico (para borrar filas)
let proyActual     = '';        // código del proyecto seleccionado
let proyFiltro     = 'ALL';     // alcance filtrado en Flujo de Caja
// El avance físico se pondera por horas programadas (así se lleva la obra);
// si todavía no se han cargado horas, proyPesos() cae solo al valor de
// contrato para no dejar todos los pesos en cero.
let proyPonderarPor = 'horas';
let proyCargado    = false;

/* ── Acceso a la hoja ─────────────────────────────────────────────── */

/** Lee qué pestañas existen ya (y su sheetId), y crea las que falten.
 *  Una sola petición para las cuatro, en vez de una por pestaña. */
async function _proyPrepararHojas() {
  const url = `${SHEETS_API}/v4/spreadsheets/${PROY_SPREADSHEET_ID}?fields=sheets(properties(sheetId,title))`;
  const resp = await fetch(url, { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  // Todo pasa por el proxy, que entra con la cuenta de servicio del sistema:
  // compartir la hoja con la cuenta personal ya no sirve de nada.
  if (resp.status === 403 || resp.status === 404) {
    let mensajeProxy = '';
    try { mensajeProxy = (await resp.clone().json()).mensaje || ''; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    if (mensajeProxy) throw new Error(mensajeProxy);
    throw new Error('No se pudo abrir la hoja de Proyectos. Compártela (como editor) con la cuenta de servicio del sistema, la misma que tienen las hojas de las sedes.');
  }
  if (!resp.ok) throw new Error('No se pudo abrir la hoja de Proyectos (HTTP ' + resp.status + ')');
  const data = await resp.json();
  proyHojaIds = {};
  (data.sheets || []).forEach(s => { proyHojaIds[s.properties.title] = s.properties.sheetId; });

  const faltantes = Object.values(PROY_SH).filter(t => !(t in proyHojaIds));
  for (const nombre of faltantes) {
    await _invAsegurarHoja(PROY_SPREADSHEET_ID, nombre, PROY_COLS[nombre]);
  }
  if (faltantes.length) {
    // Volver a pedir los sheetId de las recién creadas
    const r2 = await fetch(url, { headers: { Authorization: 'Bearer ' + googleAccessToken } });
    if (r2.ok) {
      const d2 = await r2.json();
      (d2.sheets || []).forEach(s => { proyHojaIds[s.properties.title] = s.properties.sheetId; });
    }
  }
}

/** Convierte una matriz de Sheets (primera fila = encabezados) en objetos,
 *  guardando en _row el número de fila real para poder editarla después. */
function _proyFilasAObjetos(valores, cols) {
  const filas = valores || [];
  const enc = (filas[0] || []).map(c => String(c || '').trim());
  const encabezados = enc.length ? enc : cols;
  return filas.slice(1).map((fila, i) => {
    const obj = { _row: i + 2 };
    encabezados.forEach((col, j) => { if (col) obj[col] = fila[j] !== undefined ? fila[j] : ''; });
    return obj;
  }).filter(o => encabezados.some(c => c && String(o[c] || '').trim() !== ''));
}

/** Trae las cuatro pestañas en UNA sola petición (values:batchGet). */
async function proyCargarTodo() {
  await _proyPrepararHojas();
  const rangos = Object.values(PROY_SH).map(t => `ranges=${encodeURIComponent(t + '!A1:Z100000')}`).join('&');
  // UNFORMATTED_VALUE: los montos y porcentajes llegan como números de
  // verdad, sin el formato de moneda de la hoja, para no tener que adivinar
  // si un punto es separador de miles o de decimales. Las fechas sí se
  // quieren como texto 'YYYY-MM-DD' y no como número de serie de Sheets.
  const url = `${SHEETS_API}/v4/spreadsheets/${PROY_SPREADSHEET_ID}/values:batchGet?${rangos}` +
    '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';
  const resp = await fetch(url, { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!resp.ok) throw new Error('No se pudieron leer los datos de Proyectos (HTTP ' + resp.status + ')');
  const data = await resp.json();
  const rangosLeidos = data.valueRanges || [];
  const nombres = Object.values(PROY_SH);
  const porNombre = {};
  nombres.forEach((n, i) => { porNombre[n] = _proyFilasAObjetos(rangosLeidos[i] && rangosLeidos[i].values, PROY_COLS[n]); });

  proyDatos = {
    proyectos: porNombre[PROY_SH.proyectos],
    alcances:  porNombre[PROY_SH.alcances],
    pagos:     porNombre[PROY_SH.pagos],
    avances:   porNombre[PROY_SH.avances],
  };
  proyCargado = true;

  if (!proyActual || !proyDatos.proyectos.some(p => p.Codigo === proyActual)) {
    proyActual = (proyDatos.proyectos[0] || {}).Codigo || '';
  }
}

async function _proyAppend(tab, filas) {
  await _invAsegurarHoja(PROY_SPREADSHEET_ID, tab, PROY_COLS[tab]);
  await _invAppend(PROY_SPREADSHEET_ID, tab, filas);
}

/** Sobrescribe una fila completa ya existente (identificada por su _row). */
/** Los códigos de la columna A, indexados por número de fila real.
 *  Es la forma barata de saber si la hoja se movió debajo de nosotros. */
async function _proyCodigosPorFila(tab) {
  const filas = await _invGet(PROY_SPREADSHEET_ID, tab + '!A1:A100000');
  return (filas || []).map(f => String((f && f[0]) || '').trim());
}

/** Error de "alguien más movió la hoja". Se distingue por su marca para
 *  poder recargar solo en ese caso. */
function _proyDesfase() {
  const e = new Error('Otra persona agregó o borró filas en la hoja mientras tenías esta pantalla abierta. No se guardó nada para no dañar el dato de al lado; se recargó lo último, vuelve a hacer el cambio.');
  e.desfase = true;
  return e;
}

/** Escribe VARIAS filas ya existentes en una sola petición, pero solo si
 *  cada una sigue siendo la que creíamos.
 *
 *  Sin esta comprobación, si otra persona borraba una fila mientras vos
 *  tenías la pantalla abierta, todo lo de abajo se corría un puesto y tu
 *  corrección terminaba escrita encima del registro vecino, que se perdía
 *  sin aviso. El número de fila no identifica nada por sí solo: el que
 *  manda es el código. */
async function _proyEscribirFilas(tab, cambios) {
  if (!cambios || !cambios.length) return;
  const codigos = await _proyCodigosPorFila(tab);
  cambios.forEach(c => {
    if (codigos[c.row - 1] !== String(c.codigo || '').trim()) throw _proyDesfase();
  });

  const colFin = numToCol(PROY_COLS[tab].length - 1);
  const url = `${SHEETS_API}/v4/spreadsheets/${PROY_SPREADSHEET_ID}/values:batchUpdate`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: cambios.map(c => ({ range: `${tab}!A${c.row}:${colFin}${c.row}`, values: [c.valores] })),
    }),
  });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!resp.ok) throw new Error('No se pudieron actualizar las filas (HTTP ' + resp.status + ')');
}

async function _proyEscribirFila(tab, row, valores, codigo) {
  await _proyEscribirFilas(tab, [{ row, valores, codigo }]);
}

/** Borra físicamente una fila. Se hace de una en una y siempre releyendo
 *  después, porque al borrar se corren todos los _row de abajo. */
async function _proyBorrarFila(tab, row, codigo) {
  const sheetId = proyHojaIds[tab];
  if (sheetId === undefined) throw new Error('No se encontró la pestaña ' + tab);
  // Igual que al escribir: borrar por número de fila a ciegas puede llevarse
  // el registro de al lado si alguien más ya movió la hoja.
  const codigos = await _proyCodigosPorFila(tab);
  if (codigos[row - 1] !== String(codigo || '').trim()) throw _proyDesfase();
  const url = `${SHEETS_API}/v4/spreadsheets/${PROY_SPREADSHEET_ID}:batchUpdate`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: row - 1, endIndex: row } } }],
    }),
  });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!resp.ok) throw new Error('No se pudo borrar la fila (HTTP ' + resp.status + ')');
}

/* ── Cálculo ───────────────────────────────────────────────────────
   Todo lo que el panel muestra sale de estas funciones puras, para
   poder probarlas sin tocar Google ni el DOM. */

/** Dinero que escribe una persona en una ventana de texto: "1.500" o
 *  "25.000" son miles (así se escribe en Colombia), no 1,5 ni 25. Solo para
 *  lo que llega de una ventana de pedirDatos(); los campos numéricos del
 *  formulario ya entregan el número sin separadores. */
function proyDineroEscrito(v) {
  const t = String(v ?? '').replace(/[^\d.,-]/g, '');
  return /^-?\d{1,3}(\.\d{3})+$/.test(t) ? proyNum(t.replace(/\./g, '')) : proyNum(v);
}

/** Convierte a número lo que venga de la hoja o de un campo del formulario.
 *
 *  Las lecturas piden UNFORMATTED_VALUE, así que Sheets ya devuelve números
 *  de verdad y los <input type="number"> devuelven siempre estilo JS
 *  ("15063161.664"). El texto con formato es-CO solo aparece si alguien
 *  escribió el valor a mano en la hoja, y para ese caso vale la regla:
 *  UN solo punto es decimal (JS); varios puntos son separadores de miles.
 *  Antes se trataba "15063161.664" como miles y el valor se multiplicaba
 *  por mil — un pago de 15 millones se leía como 15 mil millones. */
function proyNum(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  let s = String(v).replace(/[^\d.,-]/g, '').trim();
  if (!s) return 0;
  const puntos = (s.match(/\./g) || []).length;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');   // es-CO: coma decimal
  else if (puntos > 1) s = s.replace(/\./g, '');                     // 17.305.277 → miles
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function proyCOP(n) { return '$' + Math.round(proyNum(n)).toLocaleString('es-CO'); }

/** 'YYYY-MM-DD' → '28 ago 2026', siempre en hora local (nunca UTC, para
 *  que un corte de un viernes no se muestre como jueves). */
function proyFechaLarga(iso) {
  if (!iso) return '—';
  const s = proyIso(iso);
  if (!s) return String(iso);
  const d = new Date(s + 'T00:00:00');
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Normaliza a 'YYYY-MM-DD' desde 'YYYY-MM-DD', 'DD/MM/YYYY' o un Date. */
function proyIso(v) {
  if (!v) return '';
  if (v instanceof Date) return _isoLocal(v);
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s);
  return isNaN(d) ? '' : _isoLocal(d);
}

function proyDiasEntre(isoA, isoB) {
  return Math.round((new Date(isoB + 'T00:00:00') - new Date(isoA + 'T00:00:00')) / 86400000);
}

/* ── Vistas derivadas del proyecto activo ───────────────────────── */

function proyAlcances() {
  return proyDatos.alcances
    .filter(a => a.Proyecto === proyActual)
    .sort((a, b) => (proyNum(a.Orden) - proyNum(b.Orden)) || (proyNum(b.ValorContrato) - proyNum(a.ValorContrato)))
    .map(a => ({
      _row: a._row,
      codigo: a.Codigo,
      nombre: String(a.Alcance || '').trim(),
      valor: proyNum(a.ValorContrato),
      horas: proyNum(a.HorasProgramadas),
      inicio: proyIso(a.FechaInicio),
      fin: proyIso(a.FechaFin),
      orden: proyNum(a.Orden),
    }))
    .filter(a => a.nombre);
}

/** Líneas de pago (fecha × alcance) del proyecto activo, ordenadas. */
function proyLineasPago() {
  return proyDatos.pagos
    .filter(p => p.Proyecto === proyActual)
    .map(p => ({
      _row: p._row,
      codigo: p.Codigo,
      fecha: proyIso(p.Fecha),
      alcance: String(p.Alcance || '').trim(),
      monto: proyNum(p.Monto),
      pctAlcance: proyNum(p.PctAlcance),
      estado: String(p.Estado || 'Programado').trim(),
      nota: p.Nota || '',
    }))
    .filter(p => p.fecha)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.alcance.localeCompare(b.alcance));
}

/** Agrupa las líneas en pagos del calendario: un desembolso por fecha, con
 *  su monto sumado, acumulado y días desde el pago anterior. Si hay un
 *  alcance filtrado, el acumulado y los días se recalculan solo dentro de
 *  ese subconjunto (igual que en el panel gerencial). */
function proyPagosAgrupados(alcanceFiltro) {
  const filtro = alcanceFiltro || 'ALL';
  const lineas = proyLineasPago().filter(l => filtro === 'ALL' || l.alcance === filtro);
  const porFecha = new Map();
  lineas.forEach(l => {
    if (!porFecha.has(l.fecha)) porFecha.set(l.fecha, { fecha: l.fecha, monto: 0, lineas: [], alcances: [] });
    const g = porFecha.get(l.fecha);
    g.monto += l.monto;
    g.lineas.push(l);
    if (!g.alcances.includes(l.alcance)) g.alcances.push(l.alcance);
  });
  const grupos = Array.from(porFecha.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
  let acumulado = 0;
  grupos.forEach((g, i) => {
    acumulado += g.monto;
    g.acumulado = acumulado;
    g.dias = i === 0 ? null : proyDiasEntre(grupos[i - 1].fecha, g.fecha);
  });
  return grupos;
}

/** Peso de cada alcance dentro del proyecto: por valor de contrato o por
 *  horas programadas, según lo que esté elegido. Si el criterio elegido no
 *  tiene datos cargados, cae al otro para no dejar todo en cero. */
function proyPesos(criterio) {
  const alcances = proyAlcances();
  const modo = criterio || proyPonderarPor;
  const sumaHoras = alcances.reduce((s, a) => s + a.horas, 0);
  const sumaValor = alcances.reduce((s, a) => s + a.valor, 0);
  const usarHoras = modo === 'horas' && sumaHoras > 0;
  const total = usarHoras ? sumaHoras : sumaValor;
  const pesos = {};
  alcances.forEach(a => {
    const base = usarHoras ? a.horas : a.valor;
    pesos[a.nombre] = total > 0 ? base / total : 0;
  });
  return { pesos, total, criterio: usarHoras ? 'horas' : 'valor', sumaHoras, sumaValor };
}

/** Último % de avance registrado para cada alcance (a una fecha de corte
 *  opcional). Los alcances sin ningún dato cuentan como 0%. */
function proyAvanceUltimo(hastaIso) {
  const alcances = proyAlcances();
  const registros = proyDatos.avances
    .filter(a => a.Proyecto === proyActual)
    .map(a => ({ fecha: proyIso(a.FechaCorte), alcance: String(a.Alcance || '').trim(), pct: proyNum(a.PctAvance) }))
    .filter(a => a.fecha && a.alcance)
    .filter(a => !hastaIso || a.fecha <= hastaIso)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const ultimo = {};
  registros.forEach(r => { ultimo[r.alcance] = r; });
  return alcances.map(a => ({
    alcance: a.nombre,
    valor: a.valor,
    horas: a.horas,
    pct: ultimo[a.nombre] ? ultimo[a.nombre].pct : 0,
    fecha: ultimo[a.nombre] ? ultimo[a.nombre].fecha : null,
  }));
}

/** Fechas de corte con datos, ordenadas (los viernes que se digitaron). */
function proySemanas() {
  const set = new Set(proyDatos.avances
    .filter(a => a.Proyecto === proyActual)
    .map(a => proyIso(a.FechaCorte))
    .filter(Boolean));
  return Array.from(set).sort();
}

/** % programado acumulado de un alcance a una fecha: la suma de los
 *  PctAlcance de sus hitos de pago hasta esa fecha. Es la línea base del
 *  contrato — de ahí sale la curva S programada. */
function proyProgramadoPorAlcance(hastaIso) {
  const acumulado = {};
  proyAlcances().forEach(a => { acumulado[a.nombre] = 0; });
  proyLineasPago().forEach(l => {
    if (hastaIso && l.fecha > hastaIso) return;
    if (!(l.alcance in acumulado)) return;
    acumulado[l.alcance] += l.pctAlcance;
  });
  Object.keys(acumulado).forEach(k => { acumulado[k] = Math.min(100, acumulado[k]); });
  return acumulado;
}

/** Avance físico ponderado a una fecha: Σ (peso del alcance × su % real). */
function proyAvancePonderado(hastaIso, criterio) {
  const { pesos } = proyPesos(criterio);
  return proyAvanceUltimo(hastaIso).reduce((s, d) => s + (pesos[d.alcance] || 0) * (d.pct / 100), 0) * 100;
}

/** Avance programado ponderado a una fecha, con los mismos pesos. */
function proyProgramadoPonderado(hastaIso, criterio) {
  const { pesos } = proyPesos(criterio);
  const prog = proyProgramadoPorAlcance(hastaIso);
  return Object.keys(prog).reduce((s, alc) => s + (pesos[alc] || 0) * (prog[alc] / 100), 0) * 100;
}

/** Los puntos de la curva S: cada corte semanal con su % real y su %
 *  programado, más las fechas de pago futuras (solo programado) para que
 *  se vea el plan completo por delante. */
function proyCurvaS(criterio) {
  const cortes = proySemanas();
  const fechasPago = Array.from(new Set(proyLineasPago().map(l => l.fecha))).sort();
  const ultimoCorte = cortes.length ? cortes[cortes.length - 1] : '';
  const todas = Array.from(new Set(cortes.concat(fechasPago))).sort();
  return todas.map(f => ({
    fecha: f,
    programado: proyProgramadoPonderado(f, criterio),
    real: (ultimoCorte && f <= ultimoCorte) ? proyAvancePonderado(f, criterio) : null,
  }));
}

/** % pagado de cada alcance a la fecha (lo desembolsado sobre su contrato). */
function proyCajaPorAlcance(hastaIso) {
  const corte = hastaIso || _isoLocal(new Date());
  const pagado = {};
  proyLineasPago().forEach(l => {
    if (l.fecha > corte) return;
    pagado[l.alcance] = (pagado[l.alcance] || 0) + l.monto;
  });
  const salida = {};
  proyAlcances().forEach(a => {
    salida[a.nombre] = a.valor > 0 ? Math.min(100, (pagado[a.nombre] || 0) / a.valor * 100) : 0;
  });
  return salida;
}

/** Semáforo por alcance: real vs programado a la fecha de hoy. */
function proySemaforo(hastaIso) {
  const corte = hastaIso || _isoLocal(new Date());
  const prog = proyProgramadoPorAlcance(corte);
  const caja = proyCajaPorAlcance(corte);
  return proyAvanceUltimo(corte).map(d => {
    const programado = prog[d.alcance] || 0;
    const desvio = d.pct - programado;
    let estado = 'aldia';
    if (d.pct >= 100) estado = 'completo';
    else if (desvio <= -15) estado = 'critico';
    else if (desvio < -5) estado = 'atencion';
    return {
      alcance: d.alcance, pct: d.pct, programado, desvio, estado,
      valor: d.valor, horas: d.horas,
      pagado: caja[d.alcance] || 0,
      valorGanado: d.valor * d.pct / 100,
      horasGanadas: d.horas * d.pct / 100,
      fecha: d.fecha,
    };
  });
}

/** Alertas de tesorería del calendario de pagos, con los mismos umbrales
 *  del panel gerencial: pago concentrado, poca antelación, brecha larga. */
function proyRiesgos(grupos, totalGlobal) {
  const riesgos = [];
  (grupos || []).forEach(g => {
    const peso = totalGlobal > 0 ? (g.monto / totalGlobal) * 100 : 0;
    if (peso >= 15) riesgos.push({ nivel: 'alto', fecha: g.fecha, monto: g.monto,
      texto: `Pago concentrado — representa ${peso.toFixed(1)}% del total del proyecto en un solo desembolso.` });
    if (g.dias !== null && g.dias <= 2) riesgos.push({ nivel: 'medio', fecha: g.fecha, monto: g.monto,
      texto: `Poca antelación — solo ${g.dias} día(s) desde el pago anterior para reunir los fondos.` });
    if (g.dias !== null && g.dias >= 14) riesgos.push({ nivel: 'medio', fecha: g.fecha, monto: g.monto,
      texto: `Brecha larga previa — pasaron ${g.dias} días sin pagos antes de este desembolso.` });
  });
  return riesgos.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/* ── Panel: navegación y carga ─────────────────────────────────── */

const PROY_PALETA = ['#10233B', '#16304F', '#4A6580', '#B8892B', '#8A6314', '#3F7A5C', '#6B7686', '#C7B08A', '#7C8FA6', '#D8A94E'];
// En modo oscuro los azules de tinta casi no se ven sobre el fondo: se aclaran.
const PROY_PALETA_OSCURO = ['#6f93c0', '#9cb6d6', '#93a9c2', '#B8892B', '#e3b865', '#6cc596', '#9aa6b6', '#C7B08A', '#7C8FA6', '#D8A94E'];
function _proyPaleta() { return _temaActual() === 'dark' ? PROY_PALETA_OSCURO : PROY_PALETA; }
/** Un color de la paleta de Proyectos tal como está ahora (cambia con el
 *  modo oscuro), para las gráficas, que no leen variables de CSS. */
function _proyCss(variable) {
  return getComputedStyle(document.querySelector('.proy') || document.documentElement).getPropertyValue(variable).trim();
}
const PROY_MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
let _proyGraficas = {};

function _proyMsg(texto, tipo) {
  const el = document.getElementById('proyMsg');
  if (!el) return;
  const color = tipo === 'error' ? 'var(--proy-rojo)' : tipo === 'ok' ? 'var(--proy-verde)' : 'var(--text3)';
  el.innerHTML = texto ? `<span style="color:${color}">${esc(texto)}</span>` : '';
}

async function abrirProyectos() {
  if (!googleAccessToken) {
    alert('🔒 Primero inicia sesión en el panel izquierdo.');
    return;
  }
  // Aquí se ve el contrato completo del proyecto: valores por alcance,
  // calendario de pagos y montos. Es información de gerencia: solo admin.
  // (El proxy además le niega a los operarios la hoja de Proyectos.)
  if (!esAdmin()) {
    alert('Esta sección es solo para administradores.');
    return;
  }
  _rutaNavegar('proyectos');
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  _actualizarBottomNav(null);
  document.getElementById('panel-proyectos').classList.add('active');
  if (typeof renderSidebarOperaciones === 'function') renderSidebarOperaciones();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!proyCargado) await proyRecargar();
  else proyRenderTodo();
}

async function proyRecargar() {
  _proyMsg('Leyendo la hoja de Proyectos…');
  try {
    await proyCargarTodo();
    _proyMsg('');
    proyRenderTodo();
  } catch (e) {
    _proyMsg(e.message, 'error');
    console.error(e);
  }
}

function proyMostrarSubTab(nombre) {
  const panel = document.getElementById('panel-proyectos');
  if (!panel) return;
  _rutaSubpestana('proyectos', nombre);
  panel.querySelectorAll('.proy-subpanel').forEach(p => p.classList.remove('active'));
  panel.querySelectorAll('.proy-tab').forEach(b => b.classList.remove('active'));
  const sub = document.getElementById('proySub-' + nombre);
  const tab = panel.querySelector(`.proy-tab[data-proytab="${nombre}"]`);
  if (!sub || !tab) return;
  sub.classList.add('active');
  tab.classList.add('active');
  // Chart.js necesita medir el canvas cuando ya es visible: si se dibuja
  // dentro de un contenedor con display:none queda de 0 px de alto.
  if (nombre === 'caja')     proyRenderCaja();
  if (nombre === 'avance')   proyRenderAvance();
  if (nombre === 'alcances') proyRenderAlcances();
}

function proyCambiarProyecto(codigo) {
  proyActual = codigo;
  proyFiltro = 'ALL';
  proyRenderTodo();
}

function proyCambiarFiltro(valor) {
  proyFiltro = valor;
  proyRenderCaja();
}

function proyCambiarPonderacion(valor) {
  proyPonderarPor = valor;
  proyRenderAvance();
}

function proyImprimir() { window.print(); }

/** Qué sub-pestaña está visible ahora mismo. */
function _proySubActiva() {
  const activa = document.querySelector('#panel-proyectos .proy-subpanel.active');
  return activa ? activa.id.replace('proySub-', '') : 'caja';
}

function proyRenderTodo() {
  _proyRenderCabecera();
  const activa = _proySubActiva();
  if (activa === 'caja')     proyRenderCaja();
  if (activa === 'avance')   proyRenderAvance();
  if (activa === 'alcances') proyRenderAlcances();
}

function _proyRenderCabecera() {
  const sel = document.getElementById('proySelectProyecto');
  if (sel) {
    sel.innerHTML = proyDatos.proyectos.length
      ? proyDatos.proyectos.map(p => `<option value="${esc(p.Codigo)}" ${p.Codigo === proyActual ? 'selected' : ''}>${esc(p.Nombre || p.Codigo)}</option>`).join('')
      : '<option value="">— todavía no hay proyectos —</option>';
  }
  const p = proyDatos.proyectos.find(x => x.Codigo === proyActual);
  const titulo = document.getElementById('proyTituloNombre');
  const sub = document.getElementById('proyTituloSub');
  if (titulo) titulo.textContent = p ? (p.Nombre || p.Codigo) : 'Panel Gerencial del Proyecto';
  if (sub) {
    sub.textContent = p && (p.Cliente || p.Ubicacion)
      ? [p.Cliente, p.Ubicacion].filter(Boolean).join(' · ') + ' — flujo de caja y avance físico de obra sobre los mismos alcances.'
      : 'Dos vistas conectadas por los mismos alcances de obra: cuánto se ha pagado (flujo de caja) y cuánto se ha avanzado físicamente en campo (% de ejecución).';
  }

  const filtro = document.getElementById('proyFiltroAlcance');
  if (filtro) {
    const alcances = proyAlcances();
    filtro.innerHTML = '<option value="ALL">Todos los alcances</option>' +
      alcances.map(a => `<option value="${esc(a.nombre)}" ${a.nombre === proyFiltro ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('');
    filtro.value = alcances.some(a => a.nombre === proyFiltro) ? proyFiltro : 'ALL';
    if (filtro.value === 'ALL') proyFiltro = 'ALL';
  }

  const selPond = document.getElementById('proySelectPonderacion');
  if (selPond) selPond.value = proyPonderarPor;
}

/** Envoltura de Chart.js que destruye la gráfica anterior del mismo id. */
function _proyChart(id, cfg, plugins) {
  const canvas = document.getElementById(id);
  if (!canvas || !_graficasListas(() => _proyChart(id, cfg, plugins))) return null;
  if (_proyGraficas[id]) { try { _proyGraficas[id].destroy(); } catch (e) { /* la gráfica ya no está en pantalla */ } }
  if (plugins) cfg = Object.assign({}, cfg, { plugins: plugins });
  _proyGraficas[id] = new Chart(canvas, cfg);
  return _proyGraficas[id];
}

function _proySinDatos(mensaje) {
  return `<tr><td colspan="12" class="proy-vacio">${esc(mensaje)}</td></tr>`;
}

/* ── Sub-pestaña: Flujo de Caja ────────────────────────────────── */

/* Flujo de caja de Proyectos (auditoría M-03: antes una sola función de
   194 líneas). Cada parte recibe los pagos ya agrupados. */

/** Filtro activo, indicadores y alertas de riesgo. */
function _proyCajaIndicadores(grupos, gruposTodos, totalGlobal) {
  /* Badge del filtro */
  const badge = document.getElementById('proyFiltroBadge');
  if (badge) {
    if (proyFiltro === 'ALL') { badge.style.display = 'none'; badge.innerHTML = ''; }
    else {
      badge.style.display = 'inline-flex';
      badge.innerHTML = `Filtrado: ${esc(proyFiltro)} <span class="cerrar" data-onclick="proyCambiarFiltro('ALL')">✕</span>`;
    }
  }

  /* KPIs */
  const total = grupos.length ? grupos[grupos.length - 1].acumulado : 0;
  const mayor = grupos.reduce((a, b) => (!a || b.monto > a.monto ? b : a), null);
  const brechas = grupos.filter(g => g.dias !== null).map(g => g.dias);
  const promedio = brechas.length ? brechas.reduce((a, b) => a + b, 0) / brechas.length : 0;
  const setAlcances = new Set(grupos.flatMap(g => g.alcances));

  _proyTexto('proyKpiTotalLabel', proyFiltro === 'ALL' ? `Total del proyecto (${grupos.length} pagos)` : `Total — ${proyFiltro}`);
  _proyTexto('proyKpiTotal', proyCOP(total));
  _proyTexto('proyKpiTotalSub', proyFiltro === 'ALL'
    ? `${grupos.length} pagos programados`
    : `${grupos.length} pago(s) · ${totalGlobal > 0 ? (total / totalGlobal * 100).toFixed(1) : '0.0'}% del proyecto`);
  _proyTexto('proyKpiMax', mayor ? proyCOP(mayor.monto) : '$0');
  _proyTexto('proyKpiMaxFecha', mayor ? proyFechaLarga(mayor.fecha) : '—');
  _proyTexto('proyKpiAvgDias', promedio.toFixed(1));
  _proyTexto('proyKpiBrecha', brechas.length ? String(Math.max.apply(null, brechas)) : '0');
  _proyTexto('proyKpiAlcances', String(setAlcances.size));

  /* Alertas de riesgo */
  const riesgos = proyRiesgos(gruposTodos, totalGlobal);
  const secR = document.getElementById('proySecRiesgos');
  const panelR = document.getElementById('proyRiesgos');
  if (secR && panelR) {
    secR.style.display = riesgos.length ? 'block' : 'none';
    panelR.innerHTML = riesgos.map(r => `
      <div class="proy-riesgo">
        <div class="icono ${r.nivel === 'alto' ? '' : 'medio'}">${r.nivel === 'alto' ? '!' : '~'}</div>
        <div>
          <div class="titulo">${esc(proyFechaLarga(r.fecha))} · ${esc(proyCOP(r.monto))}</div>
          <div class="detalle">${esc(r.texto)}</div>
        </div>
      </div>`).join('');
  }
}

/** Línea de tiempo y calendario de pagos (agrupado). */
function _proyCajaCalendario(grupos) {
  /* Línea de tiempo */
  const timeline = document.getElementById('proyTimeline');
  if (timeline) {
    if (!grupos.length) timeline.innerHTML = '<div class="proy-vacio">Todavía no hay pagos registrados.</div>';
    else {
      const maxMonto = Math.max.apply(null, grupos.map(g => g.monto)) || 1;
      timeline.innerHTML = '<div class="base"></div>' + grupos.map(g => {
        const tam = 10 + (g.monto / maxMonto) * 20;
        return `<div class="proy-tseg">
          <div class="proy-tgap">${g.dias !== null ? '+' + g.dias + ' d' : '<span class="inicio">Inicio</span>'}</div>
          <div class="proy-tdot-fila"><div class="proy-tdot" style="width:${tam.toFixed(1)}px;height:${tam.toFixed(1)}px"></div></div>
          <div class="proy-tfecha">${esc(proyFechaLarga(g.fecha))}</div>
          <div class="proy-tmonto">${esc(proyCOP(g.monto))}</div>
        </div>`;
      }).join('');
    }
  }

  /* Tabla calendario (agrupada) */
  const cuerpo = document.getElementById('proyTablaPagosBody');
  if (cuerpo) {
    cuerpo.innerHTML = grupos.length ? grupos.map((g, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>${esc(proyFechaLarga(g.fecha))}</td>
        <td class="num">${esc(proyCOP(g.monto))}</td>
        <td class="num">${esc(proyCOP(g.acumulado))}</td>
        <td>${g.dias === null ? '<span class="proy-primero">— primer pago</span>' : `<span class="proy-pill ${g.dias >= 10 ? 'alta' : ''}">${g.dias} d</span>`}</td>
        <td><div class="proy-chips">${g.alcances.map(a => `<span class="proy-chip">${esc(a)}</span>`).join('')}</div></td>
      </tr>`).join('') : _proySinDatos('Todavía no hay pagos registrados para este proyecto.');
  }
}

/** Gráficas de los pagos: monto y días entre pagos, acumulado y valor por alcance. */
function _proyCajaGraficasPagos(grupos, totalGlobal, alcances) {
  /* Gráficas */
  const etiquetas = grupos.map(g => proyFechaLarga(g.fecha));
  _proyChart('proyChMontoDias', {
    data: {
      labels: etiquetas,
      datasets: [
        { type: 'bar', label: 'Monto del pago (COP)', data: grupos.map(g => g.monto), backgroundColor: '#B8892B', borderRadius: 4, yAxisID: 'y' },
        { type: 'line', label: 'Días desde pago anterior', data: grupos.map(g => g.dias === null ? 0 : g.dias), borderColor: '#4A6580', backgroundColor: '#4A6580', tension: .3, yAxisID: 'y1', pointRadius: 4 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 11 } } },
        tooltip: {
          callbacks: {
            footer: items => {
              const g = grupos[items[0].dataIndex];
              const pct = totalGlobal > 0 ? (g.monto / totalGlobal * 100).toFixed(1) : '0.0';
              return [`% del total del proyecto: ${pct}%`, 'Alcance(s):']
                .concat(g.lineas.map(l => `• ${l.alcance} (${l.pctAlcance || '—'}% de este alcance)`));
            },
          },
          footerColor: '#E9D6AC', bodySpacing: 4, footerMarginTop: 8, padding: 10,
        },
      },
      scales: {
        y:  { position: 'left', ticks: { callback: v => '$' + (v / 1e6).toFixed(0) + 'M', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } },
        y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { font: { size: 10 } } },
        x:  { ticks: { font: { size: 9 }, maxRotation: 60, minRotation: 60 } },
      },
    },
  });

  _proyChart('proyChAcumulado', {
    type: 'line',
    data: { labels: etiquetas, datasets: [{ label: 'Monto acumulado', data: grupos.map(g => g.acumulado), fill: true, backgroundColor: 'rgba(63,122,92,0.12)', borderColor: '#3F7A5C', tension: .25, pointRadius: 3 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } },
      scales: {
        y: { ticks: { callback: v => '$' + (v / 1e6).toFixed(0) + 'M', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } },
        x: { ticks: { font: { size: 9 }, maxRotation: 60, minRotation: 60 } },
      },
    },
  });

  _proyChart('proyChAlcance', {
    type: 'bar',
    data: {
      labels: alcances.map(a => a.nombre),
      datasets: [{ label: 'Valor total por alcance (COP)', data: alcances.map(a => a.valor), backgroundColor: alcances.map((a, i) => _proyPaleta()[i % PROY_PALETA.length]), borderRadius: 5 }],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { callback: v => '$' + (v / 1e6).toFixed(0) + 'M', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } },
        y: { ticks: { font: { size: 10.5 } } },
      },
    },
  });
}

/** Lo ejecutado a la fecha, el próximo pago, la participación por alcance,
 *  los lapsos entre pagos y la carga mensual (siempre del proyecto completo). */
function _proyCajaEjecucion(gruposTodos, totalGlobal, alcances, hoy) {
  /* Gauge de caja ejecutada a la fecha (siempre sobre el proyecto completo) */
  const ejecutado = gruposTodos.filter(g => g.fecha <= hoy).reduce((s, g) => s + g.monto, 0);
  const pctCaja = totalGlobal > 0 ? Math.min(100, ejecutado / totalGlobal * 100) : 0;
  _proyGauge('proyChGauge', pctCaja, '#3F7A5C', 'ejecutado a la fecha');
  _proyHtml('proyGaugeCaption', `${esc(proyCOP(ejecutado))} pagados de ${esc(proyCOP(totalGlobal))} · corte al ${esc(proyFechaLarga(hoy))}`);

  const proximo = gruposTodos.filter(g => g.fecha > hoy)[0];
  const elProximo = document.getElementById('proyProximoPago');
  if (elProximo) {
    if (proximo) {
      const faltan = proyDiasEntre(hoy, proximo.fecha);
      elProximo.innerHTML = `
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--proy-muted);margin-bottom:4px">Próximo pago</div>
        <div style="font-weight:800;font-size:18px;color:var(--proy-ink-tx)">${esc(proyCOP(proximo.monto))}</div>
        <div style="font-size:12px;color:var(--proy-slate);margin-top:2px">${esc(proyFechaLarga(proximo.fecha))} · en ${faltan} día${faltan === 1 ? '' : 's'}</div>
        <div style="font-size:11px;color:var(--proy-muted);margin-top:4px">${esc(proximo.alcances.join(', '))}</div>`;
    } else {
      elProximo.innerHTML = gruposTodos.length
        ? '<div style="font-size:12px;color:var(--proy-verde);font-weight:600">✓ Todos los pagos programados ya se ejecutaron</div>'
        : '<div style="font-size:12px;color:var(--proy-muted)">Sin pagos programados</div>';
    }
  }

  /* Donut de participación por alcance */
  const totalContrato = alcances.reduce((s, a) => s + a.valor, 0);
  _proyChart('proyChDonut', {
    type: 'doughnut',
    data: {
      labels: alcances.map(a => a.nombre),
      datasets: [{ data: alcances.map(a => totalContrato > 0 ? a.valor / totalContrato * 100 : 0), backgroundColor: _proyPaleta(), borderColor: _proyCss('--proy-panel'), borderWidth: 2 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '55%',
      plugins: {
        legend: { position: 'right', labels: { font: { size: 10 }, boxWidth: 10, padding: 8 } },
        tooltip: { callbacks: { label: c => ` ${c.label}: ${c.parsed.toFixed(1)}%` } },
      },
    },
  });

  /* Histograma de lapsos */
  const brechasTodas = gruposTodos.filter(g => g.dias !== null).map(g => g.dias);
  const rangos = [{ l: '1–3 d', min: 1, max: 3 }, { l: '4–7 d', min: 4, max: 7 }, { l: '8–14 d', min: 8, max: 14 }, { l: '15+ d', min: 15, max: Infinity }];
  _proyChart('proyChHist', {
    type: 'bar',
    data: { labels: rangos.map(r => r.l), datasets: [{ label: 'Número de pagos', data: rangos.map(r => brechasTodas.filter(d => d >= r.min && d <= r.max).length), backgroundColor: '#4A6580', borderRadius: 6, maxBarThickness: 60 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${c.parsed.y} pago(s)` } } },
      scales: { y: { beginAtZero: true, ticks: { stepSize: 1, font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } }, x: { ticks: { font: { size: 10 } } } },
    },
  });

  /* Carga mensual */
  const porMes = {};
  gruposTodos.forEach(g => {
    const d = new Date(g.fecha + 'T00:00:00');
    const clave = `${PROY_MESES[d.getMonth()]} ${d.getFullYear()}`;
    porMes[clave] = (porMes[clave] || 0) + g.monto;
  });
  _proyChart('proyChMes', {
    type: 'bar',
    data: { labels: Object.keys(porMes), datasets: [{ label: 'Monto pagado (COP)', data: Object.values(porMes), backgroundColor: '#B8892B', borderRadius: 6, maxBarThickness: 70 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + proyCOP(c.parsed.y) } } },
      scales: { y: { ticks: { callback: v => '$' + (v / 1e6).toFixed(0) + 'M', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } }, x: { ticks: { font: { size: 10 } } } },
    },
  });
}

function proyRenderCaja() {
  const alcances = proyAlcances();
  const gruposTodos = proyPagosAgrupados('ALL');
  const totalGlobal = gruposTodos.length ? gruposTodos[gruposTodos.length - 1].acumulado : 0;
  const grupos = proyPagosAgrupados(proyFiltro);
  const hoy = _isoLocal(new Date());

  _proyCajaIndicadores(grupos, gruposTodos, totalGlobal);
  _proyCajaCalendario(grupos);
  /* Tabla editable de líneas */
  _proyRenderPagosEditables();

  _proyCajaGraficasPagos(grupos, totalGlobal, alcances);
  _proyCajaEjecucion(gruposTodos, totalGlobal, alcances, hoy);
}

function _proyTexto(id, texto) { const el = document.getElementById(id); if (el) el.textContent = texto; }
function _proyHtml(id, htmlTexto)  { const el = document.getElementById(id); if (el) el.innerHTML = htmlTexto; }

/** El medidor de media luna con el % dibujado en el centro. */
function _proyGauge(id, pct, color, leyenda) {
  const valor = Math.max(0, Math.min(100, pct || 0));
  _proyChart(id, {
    type: 'doughnut',
    data: { labels: ['Ejecutado', 'Pendiente'], datasets: [{ data: [valor, 100 - valor], backgroundColor: [color, _proyCss('--proy-line')], borderWidth: 0, circumference: 180, rotation: 270, cutout: '75%' }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { enabled: false } } },
  }, [{
    id: id + 'Etiqueta',
    afterDraw(chart) {
      const { ctx, chartArea } = chart;
      if (!chartArea) return;
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 26px system-ui, sans-serif'; ctx.fillStyle = _proyCss('--proy-ink-tx');
      ctx.fillText(valor.toFixed(1) + '%', chartArea.width / 2 + chartArea.left, chartArea.top + chartArea.height * 0.62);
      ctx.font = '500 11px system-ui, sans-serif'; ctx.fillStyle = _proyCss('--proy-muted');
      ctx.fillText(leyenda, chartArea.width / 2 + chartArea.left, chartArea.top + chartArea.height * 0.62 + 22);
      ctx.restore();
    },
  }]);
}

/* ── Sub-pestaña: Avance de Obra ───────────────────────────────── */

function proyRenderAvance() {
  const alcances = proyAlcances();
  const hoy = _isoLocal(new Date());
  const info = proyPesos();
  const semanas = proySemanas();
  const ultimoCorte = semanas.length ? semanas[semanas.length - 1] : '';

  /* Aviso si el criterio pedido no tiene datos */
  const nota = document.getElementById('proyPonderacionNota');
  if (nota) {
    if (proyPonderarPor === 'horas' && info.criterio !== 'horas') {
      nota.style.display = 'inline-flex';
      nota.textContent = 'Sin horas programadas cargadas — se pondera por valor de contrato';
    } else if (info.criterio === 'horas') {
      nota.style.display = 'inline-flex';
      nota.textContent = `${Math.round(info.sumaHoras).toLocaleString('es-CO')} h programadas en total`;
    } else {
      nota.style.display = 'none'; nota.textContent = '';
    }
  }

  const real = proyAvancePonderado(ultimoCorte || hoy);
  const programado = proyProgramadoPonderado(hoy);
  const desvio = real - programado;
  const ultimos = proyAvanceUltimo(ultimoCorte || hoy);
  const completos = ultimos.filter(d => d.pct >= 100).length;
  const sinIniciar = ultimos.filter(d => d.pct <= 0).length;
  const totalContrato = alcances.reduce((s, a) => s + a.valor, 0);
  const totalHoras = alcances.reduce((s, a) => s + a.horas, 0);
  const valorGanado = ultimos.reduce((s, d) => s + d.valor * d.pct / 100, 0);
  const horasGanadas = ultimos.reduce((s, d) => s + d.horas * d.pct / 100, 0);

  _proyTexto('proyAvKpiGlobal', real.toFixed(1) + '%');
  _proyTexto('proyAvKpiGlobalSub', info.criterio === 'horas' ? 'ponderado por horas programadas' : 'ponderado por valor de contrato');
  _proyTexto('proyAvKpiDesvio', (desvio >= 0 ? '+' : '') + desvio.toFixed(1) + ' pp');
  _proyTexto('proyAvKpiDesvioSub', `programado a hoy: ${programado.toFixed(1)}%`);
  const elDesvio = document.getElementById('proyAvKpiDesvio');
  if (elDesvio) elDesvio.style.color = desvio < -5 ? 'var(--proy-rojo)' : desvio >= 0 ? 'var(--proy-verde)' : 'var(--proy-gold-tx)';
  _proyTexto('proyAvKpiCompletos', `${completos} / ${alcances.length}`);
  _proyTexto('proyAvKpiSinIniciar', `${sinIniciar} sin iniciar`);
  _proyTexto('proyAvKpiValor', proyCOP(valorGanado));
  _proyTexto('proyAvKpiValorSub', `de ${proyCOP(totalContrato)} en contrato`);
  _proyTexto('proyAvKpiHoras', Math.round(horasGanadas).toLocaleString('es-CO') + ' h');
  _proyTexto('proyAvKpiHorasSub', totalHoras > 0 ? `de ${Math.round(totalHoras).toLocaleString('es-CO')} h programadas` : 'sin horas programadas cargadas');

  _proyGauge('proyChAvGauge', real, '#B8892B', 'ejecutado en obra');
  _proyHtml('proyAvGaugeCaption', `${esc(proyCOP(valorGanado))} ejecutados de ${esc(proyCOP(totalContrato))} en valor de contrato${semanas.length ? ' · último corte ' + esc(proyFechaLarga(ultimoCorte)) : ''}`);

  /* Caja vs avance por alcance */
  const caja = proyCajaPorAlcance(hoy);
  _proyChart('proyChCajaVsAvance', {
    type: 'bar',
    data: {
      labels: alcances.map(a => a.nombre),
      datasets: [
        { label: '% Pagado (caja)', data: alcances.map(a => caja[a.nombre] || 0), backgroundColor: '#4A6580', borderRadius: 4, maxBarThickness: 16 },
        { label: '% Ejecutado (obra)', data: ultimos.map(d => d.pct), backgroundColor: '#B8892B', borderRadius: 4, maxBarThickness: 16 },
      ],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { font: { size: 10.5 } } } },
      scales: {
        x: { min: 0, max: 100, ticks: { callback: v => v + '%', font: { size: 9 } }, grid: { color: _proyCss('--proy-line') } },
        y: { ticks: { font: { size: 9.5 } } },
      },
    },
  });

  /* Curva S: programado vs ejecutado */
  const curva = proyCurvaS();
  _proyChart('proyChCurvaS', {
    type: 'line',
    data: {
      labels: curva.map(p => proyFechaLarga(p.fecha)),
      datasets: [
        { label: 'Programado (línea base)', data: curva.map(p => p.programado), borderColor: '#4A6580', backgroundColor: 'rgba(74,101,128,0.08)', borderDash: [6, 4], tension: .3, pointRadius: 3, fill: true },
        { label: 'Ejecutado real', data: curva.map(p => p.real), borderColor: '#B8892B', backgroundColor: 'rgba(184,137,43,0.14)', tension: .3, pointRadius: 4, borderWidth: 2.5, fill: true, spanGaps: false },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 10.5 }, usePointStyle: true, boxWidth: 8 } },
        tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.parsed.y === null ? '—' : c.parsed.y.toFixed(1) + '%'}` } },
      },
      scales: {
        y: { min: 0, max: 100, ticks: { callback: v => v + '%', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } },
        x: { ticks: { font: { size: 9 }, maxRotation: 60, minRotation: 60 }, grid: { display: false } },
      },
    },
  });

  /* Curva por alcance (una línea por frente de obra) */
  const porAlcance = {};
  proyDatos.avances.filter(a => a.Proyecto === proyActual).forEach(a => {
    const f = proyIso(a.FechaCorte), alc = String(a.Alcance || '').trim();
    if (!f || !alc) return;
    porAlcance[alc] = porAlcance[alc] || {};
    porAlcance[alc][f] = proyNum(a.PctAvance);
  });
  _proyChart('proyChCurvaAlcances', {
    type: 'line',
    data: {
      labels: semanas.map(proyFechaLarga),
      datasets: alcances.map((a, i) => ({
        label: a.nombre,
        data: semanas.map(s => (porAlcance[a.nombre] && porAlcance[a.nombre][s] !== undefined) ? porAlcance[a.nombre][s] : null),
        borderColor: _proyPaleta()[i % PROY_PALETA.length], backgroundColor: _proyPaleta()[i % PROY_PALETA.length],
        tension: .3, spanGaps: true, pointRadius: 4, pointHoverRadius: 6, borderWidth: 2.25,
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 10.5 }, usePointStyle: true, boxWidth: 8 } },
        tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${c.formattedValue}%` } },
      },
      scales: {
        y: { min: 0, max: 100, ticks: { callback: v => v + '%', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } },
        x: { ticks: { font: { size: 9 } }, grid: { display: false } },
      },
    },
  });

  /* Barras del % actual */
  _proyChart('proyChAvBarras', {
    type: 'bar',
    data: {
      labels: ultimos.map(d => d.alcance),
      datasets: [{ data: ultimos.map(d => d.pct), backgroundColor: ultimos.map(d => d.pct >= 100 ? '#3F7A5C' : d.pct > 0 ? '#B8892B' : '#C7CDD4'), borderRadius: 5, maxBarThickness: 36 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + c.formattedValue + '%' } } },
      scales: {
        y: { min: 0, max: 100, ticks: { callback: v => v + '%', font: { size: 10 } }, grid: { color: _proyCss('--proy-line') } },
        x: { ticks: { font: { size: 9 }, maxRotation: 40, minRotation: 40 }, grid: { display: false } },
      },
    },
  });

  /* Semáforo */
  const semaforo = proySemaforo(hoy);
  const etiquetaEstado = { completo: 'Completado', aldia: 'Al día', atencion: 'Atención', critico: 'Crítico' };
  _proyHtml('proyTablaSemaforoBody', semaforo.length ? semaforo.map(s => `
    <tr>
      <td>${esc(s.alcance)}</td>
      <td class="num">${s.pct.toFixed(1)}%</td>
      <td class="num">${s.programado.toFixed(1)}%</td>
      <td class="num"><span class="${s.desvio < 0 ? 'proy-desvio-neg' : 'proy-desvio-pos'}">${(s.desvio >= 0 ? '+' : '') + s.desvio.toFixed(1)} pp</span></td>
      <td class="num">${s.pagado.toFixed(1)}%</td>
      <td class="num">${esc(proyCOP(s.valorGanado))}</td>
      <td class="num">${Math.round(s.horasGanadas).toLocaleString('es-CO')} h</td>
      <td><span class="proy-estado ${s.estado}">${esc(etiquetaEstado[s.estado] || s.estado)}</span></td>
    </tr>`).join('') : _proySinDatos('Agrega los alcances del proyecto para ver el semáforo.'));

  proyRenderCaptura();
  _proyRenderHistorialAvances();
}

/** Precarga el formulario de captura semanal con el último % de cada
 *  alcance, para que el viernes solo haya que corregir lo que cambió. */
function proyRenderCaptura() {
  const input = document.getElementById('proyFechaCorte');
  if (!input) return;
  if (!input.value) input.value = _proyViernesMasCercano();
  const corte = proyIso(input.value);

  const aviso = document.getElementById('proyCorteAviso');
  if (aviso) {
    const d = new Date(corte + 'T00:00:00');
    const yaExiste = proySemanas().includes(corte);
    aviso.style.display = 'inline-flex';
    aviso.textContent = isNaN(d) ? 'Elige una fecha'
      : (d.getDay() !== 5 ? 'Ojo: no es viernes' : '') + (yaExiste ? (d.getDay() !== 5 ? ' · ' : '') + 'Ya hay datos de este corte — se sobrescriben' : '');
    if (!aviso.textContent) aviso.style.display = 'none';
  }

  // El "anterior" es el último dato ESTRICTAMENTE antes de este corte, para
  // que reabrir un corte ya digitado no se compare consigo mismo.
  const anteriores = {};
  proyAvanceUltimo(_proyDiaAnterior(corte)).forEach(d => { anteriores[d.alcance] = d.pct; });
  const deEsteCorte = {};
  proyDatos.avances
    .filter(a => a.Proyecto === proyActual && proyIso(a.FechaCorte) === corte)
    .forEach(a => { deEsteCorte[String(a.Alcance || '').trim()] = { pct: proyNum(a.PctAvance), obs: a.Observacion || '' }; });

  const alcances = proyAlcances();
  _proyHtml('proyTablaCapturaBody', alcances.length ? alcances.map(a => {
    const previo = anteriores[a.nombre] || 0;
    const ya = deEsteCorte[a.nombre];
    const valor = ya ? ya.pct : previo;
    const estado = valor >= 100 ? 'completo' : valor > 0 ? 'progreso' : 'sininiciar';
    const texto = valor >= 100 ? 'Completado' : valor > 0 ? 'En progreso' : 'Sin iniciar';
    return `<tr>
      <td>${esc(a.nombre)}</td>
      <td class="num">${previo.toFixed(0)}%</td>
      <td><input class="num" type="number" min="0" max="100" step="0.1" value="${valor}" data-proy-captura="${esc(a.nombre)}" data-oninput="proyPintarEstadoCaptura(this)"></td>
      <td><input type="text" placeholder="opcional" value="${esc(ya ? ya.obs : '')}" data-proy-captura-obs="${esc(a.nombre)}"></td>
      <td><span class="proy-estado ${estado}">${texto}</span></td>
    </tr>`;
  }).join('') : _proySinDatos('Primero agrega los alcances del proyecto en la pestaña "Alcances y contrato".'));
}

/** Refresca el chip de estado mientras se digita, sin volver a dibujar todo. */
function proyPintarEstadoCaptura(input) {
  const fila = input.closest('tr');
  if (!fila) return;
  const chip = fila.querySelector('.proy-estado');
  if (!chip) return;
  const v = proyNum(input.value);
  chip.className = 'proy-estado ' + (v >= 100 ? 'completo' : v > 0 ? 'progreso' : 'sininiciar');
  chip.textContent = v >= 100 ? 'Completado' : v > 0 ? 'En progreso' : 'Sin iniciar';
}

function _proyDiaAnterior(iso) {
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  d.setDate(d.getDate() - 1);
  return _isoLocal(d);
}

/** El viernes de esta semana (o el de hoy, si hoy es viernes). */
function _proyViernesMasCercano() {
  const d = new Date();
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  return _isoLocal(d);
}

// Cada corte deja una fila por alcance: con 10 alcances, un año de viernes
// son más de 500 filas. Por defecto se muestran los últimos cortes y se
// puede desplegar todo.
const PROY_CORTES_VISIBLES = 4;
let proyVerTodosLosCortes = false;

function proyAlternarCortes() {
  proyVerTodosLosCortes = !proyVerTodosLosCortes;
  _proyRenderHistorialAvances();
}

function _proyRenderHistorialAvances() {
  const semanas = proySemanas().slice().reverse();
  const visibles = proyVerTodosLosCortes ? semanas : semanas.slice(0, PROY_CORTES_VISIBLES);
  const ocultos = semanas.length - visibles.length;

  const pie = document.getElementById('proyCortesPie');
  if (pie) {
    pie.innerHTML = semanas.length > PROY_CORTES_VISIBLES
      ? `<button class="proy-btn-ghost" data-onclick="proyAlternarCortes()">${proyVerTodosLosCortes
          ? 'Mostrar solo los últimos ' + PROY_CORTES_VISIBLES + ' cortes'
          : 'Ver los ' + ocultos + ' cortes anteriores'}</button>`
      : '';
  }

  const filas = proyDatos.avances
    .filter(a => visibles.includes(proyIso(a.FechaCorte)))
    .filter(a => a.Proyecto === proyActual)
    .map(a => ({ _row: a._row, codigo: a.Codigo, fecha: proyIso(a.FechaCorte), alcance: String(a.Alcance || '').trim(), pct: proyNum(a.PctAvance), obs: a.Observacion || '', usuario: a.Usuario || '' }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.alcance.localeCompare(b.alcance));

  _proyHtml('proyTablaAvancesBody', filas.length ? filas.map(f => {
    const estado = f.pct >= 100 ? 'completo' : f.pct > 0 ? 'progreso' : 'sininiciar';
    const texto = f.pct >= 100 ? 'Completado' : f.pct > 0 ? 'En progreso' : 'Sin iniciar';
    return `<tr>
      <td>${esc(proyFechaLarga(f.fecha))}</td>
      <td>${esc(f.alcance)}</td>
      <td><input class="num" type="number" min="0" max="100" step="0.1" value="${f.pct}" data-onchange="proyEditarAvance(${f._row}, 'PctAvance', this.value)"></td>
      <td><input type="text" value="${esc(f.obs)}" data-onchange="proyEditarAvance(${f._row}, 'Observacion', this.value)"></td>
      <td>${esc(f.usuario || '—')}</td>
      <td><span class="proy-estado ${estado}">${texto}</span></td>
      <td><button class="proy-borrar" title="Eliminar este registro" data-onclick="proyBorrarAvance(${f._row})">✕</button></td>
    </tr>`;
  }).join('') : _proySinDatos('Todavía no se ha digitado ningún corte de avance.'));
}

/* ── Sub-pestaña: Alcances y contrato ──────────────────────────── */

/* ── Carga inicial del contrato ─────────────────────────────────────
   El contrato y el calendario de pagos del panel gerencial que se venía
   manejando por fuera del sistema, para no tener que digitar 31 filas a
   mano la primera vez. Cada línea es (fecha, monto, % de ese alcance).
   Las horas programadas van en cero a propósito: no estaban en el panel
   y hay que definirlas para que el avance se pondere por horas. */
const PROY_CONTRATO_INICIAL = [
  { alcance: 'ALCANCE (ESTRUCTURAL)', valor: 350200000, pagos: [
    ['2026-09-16', 105060000, 30], ['2026-10-16', 105060000, 30], ['2026-11-03', 140080000, 40]] },
  { alcance: 'ALCANCE (ELECTRICO)', valor: 308829643, pagos: [
    ['2026-09-16', 92648892.9, 30], ['2026-11-03', 92648892.9, 30], ['2026-11-10', 123531857.2, 40]] },
  { alcance: 'ALCANCE (BOMBAS Y TK EXPANSION)', valor: 213402700, pagos: [
    ['2026-09-16', 106701350, 50], ['2026-10-23', 85361080, 40], ['2026-11-11', 21340270, 10]] },
  { alcance: 'ALCANCE (INSTALACION TUBERIAS)', valor: 205000000, pagos: [
    ['2026-10-16', 61500000, 30], ['2026-11-04', 61500000, 30], ['2026-11-10', 82000000, 40]] },
  { alcance: 'ALCANCE (COMPRA TUBERIAS)', valor: 184508597, pagos: [
    ['2026-10-09', 184508597, 100]] },
  { alcance: 'ALCANCE (CIVIL)', valor: 50210538.88, pagos: [
    ['2026-10-02', 15063161.664, 30], ['2026-10-16', 15063161.664, 30], ['2026-10-20', 20084215.552, 40]] },
  { alcance: 'ALCANCE (IZAJES INSTALACION GRUA 120 TON)', valor: 39000000, pagos: [
    ['2026-10-30', 39000000, 100]] },
  { alcance: 'ESTUDIOS CIVILES Y ESTRUCTURALES', valor: 34610555, pagos: [
    ['2026-08-28', 17305277, 50], ['2026-10-07', 17305277, 50]] },
  { alcance: 'VALIDACION SISTEMA HIDR CON DINSO', valor: 16668225, pagos: [
    ['2026-09-11', 16668225, 100]] },
  { alcance: 'CARRO TANQUE ARRANQUE DE EQUIPOS', valor: 10948000, pagos: [
    ['2026-11-06', 10948000, 100]] },
];

/** Deja el proyecto, sus alcances y su calendario de pagos escritos en la
 *  hoja de una sola vez. Solo se ofrece con la hoja vacía, así que no hay
 *  riesgo de duplicar un proyecto que ya exista. */
async function proySembrarPanelGerencial() {
  if (proyDatos.proyectos.length) { alert('La hoja ya tiene proyectos; esta carga inicial es solo para una hoja vacía.'); return; }
  const datos = await pedirDatos({
    titulo: 'Cargar el contrato inicial',
    texto: 'Se crea el proyecto con sus alcances y su calendario de pagos.',
    campos: [{ nombre: 'nombre', etiqueta: 'Nombre del proyecto', valor: 'Ampliación de planta', requerido: true }],
    aceptar: 'Cargar contrato',
  });
  if (!datos) return;
  const nombre = datos.nombre;
  const boton = document.getElementById('proyBtnSembrar');
  if (boton) boton.disabled = true;
  try {
    _proyMsg('Cargando el contrato en la hoja…');
    const codigo = _codigoConsecutivoUnico('PRY', proyDatos.proyectos, 3);
    const fechas = PROY_CONTRATO_INICIAL.flatMap(a => a.pagos.map(p => p[0])).sort();

    await _proyAppend(PROY_SH.proyectos, [_proyFilaDeObjeto(PROY_SH.proyectos, {
      Codigo: codigo, Nombre: nombre.trim(), Cliente: '', Ubicacion: '',
      FechaInicio: fechas[0], FechaFin: '', Estado: 'En ejecución', Moneda: 'COP', Notas: '',
    })]);

    const alcances = [], pagos = [];
    PROY_CONTRATO_INICIAL.forEach((a, i) => {
      alcances.push({
        Codigo: _codigoConsecutivoUnico('ALC', alcances, 3),
        Proyecto: codigo, Alcance: a.alcance, ValorContrato: a.valor,
        HorasProgramadas: 0, FechaInicio: '', FechaFin: '', Orden: i + 1,
      });
      a.pagos.forEach(([fecha, monto, pct]) => pagos.push({
        Codigo: _codigoConsecutivoUnico('PAG', pagos, 4),
        Proyecto: codigo, Fecha: fecha, Alcance: a.alcance, Monto: monto, PctAlcance: pct,
        Estado: 'Programado', Nota: '', Usuario: _proyUsuario(), FechaRegistro: _proyAhora(),
      }));
    });
    await _proyAppend(PROY_SH.alcances, alcances.map(o => _proyFilaDeObjeto(PROY_SH.alcances, o)));
    await _proyAppend(PROY_SH.pagos, pagos.map(o => _proyFilaDeObjeto(PROY_SH.pagos, o)));

    await proyCargarTodo();
    proyActual = codigo;
    _proyMsg(`Cargado: ${alcances.length} alcances y ${pagos.length} líneas de pago. Ahora llena las horas programadas de cada alcance.`, 'ok');
    proyRenderTodo();
  } catch (e) {
    _proyMsg(e.message + ' — revisa la hoja antes de volver a intentar, puede haber quedado a medias.', 'error');
  } finally {
    if (boton) boton.disabled = false;
  }
}

function proyRenderAlcances() {
  // La carga inicial solo tiene sentido con la hoja recién creada.
  const vacia = proyDatos.proyectos.length === 0;
  const boton = document.getElementById('proyBtnSembrar');
  const nota  = document.getElementById('proySembrarNota');
  if (boton) boton.style.display = vacia ? 'inline-block' : 'none';
  if (nota)  nota.style.display  = vacia ? 'block' : 'none';

  _proyHtml('proyTablaProyectosBody', proyDatos.proyectos.length ? proyDatos.proyectos.map(p => `
    <tr${p.Codigo === proyActual ? ' style="background:rgba(184,137,43,.08)"' : ''}>
      <td>${esc(p.Codigo)}</td>
      <td><input type="text" value="${esc(p.Nombre || '')}" data-onchange="proyEditarProyecto(${p._row}, 'Nombre', this.value)"></td>
      <td><input type="text" value="${esc(p.Cliente || '')}" data-onchange="proyEditarProyecto(${p._row}, 'Cliente', this.value)"></td>
      <td><input type="date" value="${esc(proyIso(p.FechaInicio))}" data-onchange="proyEditarProyecto(${p._row}, 'FechaInicio', this.value)"></td>
      <td><input type="date" value="${esc(proyIso(p.FechaFin))}" data-onchange="proyEditarProyecto(${p._row}, 'FechaFin', this.value)"></td>
      <td><input type="text" value="${esc(p.Estado || '')}" data-onchange="proyEditarProyecto(${p._row}, 'Estado', this.value)"></td>
      <td>${p.Codigo === proyActual ? '<span class="proy-estado aldia">Activo</span>' : `<button class="proy-btn-ghost" data-onclick="proyCambiarProyecto(${_jsArg(p.Codigo)})">Ver</button>`}</td>
    </tr>`).join('') : _proySinDatos('Todavía no hay proyectos. Crea el primero con "+ Nuevo proyecto".'));

  const alcances = proyAlcances();
  const sumaValor = alcances.reduce((s, a) => s + a.valor, 0);
  const sumaHoras = alcances.reduce((s, a) => s + a.horas, 0);
  _proyHtml('proyTablaAlcancesBody', alcances.length ? alcances.map((a, i) => `
    <tr>
      <td class="num">${i + 1}</td>
      <td><input type="text" value="${esc(a.nombre)}" data-onchange="proyEditarAlcance(${a._row}, 'Alcance', this.value)"></td>
      <td><input class="num" type="number" step="0.01" min="0" value="${a.valor}" data-onchange="proyEditarAlcance(${a._row}, 'ValorContrato', this.value)"></td>
      <td><input class="num" type="number" step="0.5" min="0" value="${a.horas}" data-onchange="proyEditarAlcance(${a._row}, 'HorasProgramadas', this.value)"></td>
      <td class="num">${sumaValor > 0 ? (a.valor / sumaValor * 100).toFixed(1) : '0.0'}%</td>
      <td class="num">${sumaHoras > 0 ? (a.horas / sumaHoras * 100).toFixed(1) : '—'}</td>
      <td><button class="proy-borrar" title="Eliminar alcance" data-onclick="proyBorrarAlcance(${a._row})">✕</button></td>
    </tr>`).join('') +
    `<tr style="font-weight:700;background:var(--proy-paper)">
      <td></td><td>Total</td>
      <td class="num">${esc(proyCOP(sumaValor))}</td>
      <td class="num">${Math.round(sumaHoras).toLocaleString('es-CO')} h</td>
      <td class="num">100%</td><td class="num">${sumaHoras > 0 ? '100%' : '—'}</td><td></td>
    </tr>`
    : _proySinDatos('Este proyecto todavía no tiene alcances. Agrégalos con "+ Agregar alcance".'));
}

function _proyRenderPagosEditables() {
  const lineas = proyLineasPago();
  const alcances = proyAlcances();
  const opciones = alc => alcances.map(a => `<option value="${esc(a.nombre)}" ${a.nombre === alc ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('') +
    (alcances.some(a => a.nombre === alc) || !alc ? '' : `<option value="${esc(alc)}" selected>${esc(alc)} (no está en la lista)</option>`);

  _proyHtml('proyTablaPagosEditBody', lineas.length ? lineas.map(l => `
    <tr>
      <td><input type="date" value="${esc(l.fecha)}" data-onchange="proyEditarPago(${l._row}, 'Fecha', this.value)"></td>
      <td><select data-onchange="proyEditarPago(${l._row}, 'Alcance', this.value)">${opciones(l.alcance)}</select></td>
      <td><input class="num" type="number" step="0.01" min="0" value="${l.monto}" data-onchange="proyEditarPago(${l._row}, 'Monto', this.value)"></td>
      <td><input class="num" type="number" step="0.1" min="0" max="100" value="${l.pctAlcance}" data-onchange="proyEditarPago(${l._row}, 'PctAlcance', this.value)"></td>
      <td><select data-onchange="proyEditarPago(${l._row}, 'Estado', this.value)">
        ${['Programado', 'Pagado'].map(e => `<option value="${e}" ${e === l.estado ? 'selected' : ''}>${e}</option>`).join('')}
      </select></td>
      <td><input type="text" value="${esc(l.nota)}" data-onchange="proyEditarPago(${l._row}, 'Nota', this.value)"></td>
      <td><button class="proy-borrar" title="Eliminar línea" data-onclick="proyBorrarPago(${l._row})">✕</button></td>
    </tr>`).join('') : _proySinDatos('Todavía no hay líneas de pago para este proyecto.'));
}

/* ── Escritura ─────────────────────────────────────────────────────
   Todo cambio se manda a la hoja de una vez: no hay copia local que se
   pueda quedar desfasada entre dos personas editando el mismo proyecto. */

function _proyUsuario() { return (currentUser && currentUser.name) || 'Sistema'; }
function _proyAhora()   { return new Date().toISOString(); }

/** La lista de objetos de una pestaña (para buscar por _row y para que
 *  _codigoConsecutivoUnico vea los códigos ya usados). */
function _proyListaDe(tab) {
  if (tab === PROY_SH.proyectos) return proyDatos.proyectos;
  if (tab === PROY_SH.alcances)  return proyDatos.alcances;
  if (tab === PROY_SH.pagos)     return proyDatos.pagos;
  return proyDatos.avances;
}

function _proyFilaDeObjeto(tab, obj) {
  return PROY_COLS[tab].map(c => (obj[c] === undefined || obj[c] === null) ? '' : obj[c]);
}

/** Cambia UN campo de una fila ya existente y la reescribe completa. */
async function _proyEditarCampo(tab, row, campo, valor) {
  const obj = _proyListaDe(tab).find(o => o._row === row);
  if (!obj) { _proyMsg('No se encontró la fila; vuelve a actualizar.', 'error'); return; }
  const anterior = obj[campo];
  obj[campo] = valor;
  try {
    _proyMsg('Guardando…');
    await _proyEscribirFila(tab, row, _proyFilaDeObjeto(tab, obj), obj.Codigo);
    _proyMsg('Guardado.', 'ok');
    proyRenderTodo();
  } catch (e) {
    obj[campo] = anterior;               // deshacer para no mentirle a la pantalla
    _proyMsg(e.message, 'error');
    if (e.desfase) await proyCargarTodo();   // traer lo que sí quedó en la hoja
    proyRenderTodo();
  }
}

async function _proyAgregarFila(tab, obj) {
  try {
    _proyMsg('Guardando…');
    await _proyAppend(tab, [_proyFilaDeObjeto(tab, obj)]);
    await proyCargarTodo();
    _proyMsg('Guardado.', 'ok');
    proyRenderTodo();
  } catch (e) { _proyMsg(e.message, 'error'); }
}

/** Borrar corre las filas de abajo, así que hay que releer siempre después. */
async function _proyEliminarFila(tab, row, pregunta, aceptar = 'Eliminar') {
  const obj = _proyListaDe(tab).find(o => o._row === row);
  if (!obj) { _proyMsg('No se encontró la fila; vuelve a actualizar.', 'error'); return; }
  const [titulo, ...resto] = String(pregunta).split('\n\n');
  if (!(await confirmarAccion({ titulo, texto: resto.join('\n\n'), aceptar, peligro: true }))) return;
  try {
    _proyMsg('Eliminando…');
    await _proyBorrarFila(tab, row, obj.Codigo);
    await proyCargarTodo();
    _proyMsg('Eliminado.', 'ok');
    proyRenderTodo();
  } catch (e) {
    _proyMsg(e.message, 'error');
    if (e.desfase) { await proyCargarTodo(); proyRenderTodo(); }
  }
}

/* ── Proyectos ─────────────────────────────────────────────────── */

async function proyNuevoProyecto() {
  const datos = await pedirDatos({
    titulo: 'Nuevo proyecto',
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre del proyecto', requerido: true },
      { nombre: 'cliente', etiqueta: 'Cliente (opcional)' },
    ],
    aceptar: 'Crear proyecto',
  });
  if (!datos) return;
  const nombre = datos.nombre, cliente = datos.cliente || '';
  const codigo = _codigoConsecutivoUnico('PRY', proyDatos.proyectos, 3);
  await _proyAgregarFila(PROY_SH.proyectos, {
    Codigo: codigo, Nombre: nombre.trim(), Cliente: cliente.trim(), Ubicacion: '',
    FechaInicio: _isoLocal(new Date()), FechaFin: '', Estado: 'En ejecución', Moneda: 'COP', Notas: '',
  });
  proyActual = codigo;
  proyRenderTodo();
}

function proyEditarProyecto(row, campo, valor) { return _proyEditarCampo(PROY_SH.proyectos, row, campo, valor); }

/* ── Alcances ──────────────────────────────────────────────────── */

async function proyNuevoAlcance() {
  if (!proyActual) { alert('Primero crea un proyecto.'); return; }
  const datos = await pedirDatos({
    titulo: 'Nuevo alcance',
    campos: [
      { nombre: 'nombre', etiqueta: 'Nombre del alcance (frente de obra)', requerido: true },
      { nombre: 'valor', etiqueta: 'Valor de contrato', tipo: 'number', valor: '0', ayuda: 'Solo números; los puntos de miles se entienden.' },
      { nombre: 'horas', etiqueta: 'Horas programadas', tipo: 'number', valor: '0', ayuda: 'Sirven para ponderar el avance físico.' },
    ],
    aceptar: 'Crear alcance',
  });
  if (!datos) return;
  const { nombre, valor, horas } = datos;
  const mios = proyDatos.alcances.filter(a => a.Proyecto === proyActual);
  await _proyAgregarFila(PROY_SH.alcances, {
    Codigo: _codigoConsecutivoUnico('ALC', proyDatos.alcances, 3),
    Proyecto: proyActual, Alcance: nombre.trim(),
    ValorContrato: proyDineroEscrito(valor), HorasProgramadas: proyNum(horas),
    FechaInicio: '', FechaFin: '', Orden: mios.length + 1,
  });
}

function proyEditarAlcance(row, campo, valor) {
  const limpio = (campo === 'ValorContrato' || campo === 'HorasProgramadas') ? proyNum(valor) : valor;
  return _proyEditarCampo(PROY_SH.alcances, row, campo, limpio);
}

function proyBorrarAlcance(row) {
  const a = proyDatos.alcances.find(o => o._row === row);
  return _proyEliminarFila(PROY_SH.alcances, row,
    `¿Eliminar el alcance "${a ? a.Alcance : ''}"?\n\nSus pagos y avances ya registrados NO se borran, pero dejarán de contarse en los totales.`, 'Eliminar alcance');
}

/* ── Pagos ─────────────────────────────────────────────────────── */

async function proyNuevoPago() {
  if (!proyActual) { alert('Primero crea un proyecto.'); return; }
  const alcances = proyAlcances();
  if (!alcances.length) { alert('Primero agrega los alcances del proyecto.'); return; }
  await _proyAgregarFila(PROY_SH.pagos, {
    Codigo: _codigoConsecutivoUnico('PAG', proyDatos.pagos, 4),
    Proyecto: proyActual, Fecha: _isoLocal(new Date()), Alcance: alcances[0].nombre,
    Monto: 0, PctAlcance: 0, Estado: 'Programado', Nota: '',
    Usuario: _proyUsuario(), FechaRegistro: _proyAhora(),
  });
}

function proyEditarPago(row, campo, valor) {
  const limpio = (campo === 'Monto' || campo === 'PctAlcance') ? proyNum(valor)
               : campo === 'Fecha' ? proyIso(valor) : valor;
  return _proyEditarCampo(PROY_SH.pagos, row, campo, limpio);
}

function proyBorrarPago(row) {
  const p = proyDatos.pagos.find(o => o._row === row);
  return _proyEliminarFila(PROY_SH.pagos, row,
    `¿Eliminar la línea de pago de ${p ? proyFechaLarga(proyIso(p.Fecha)) : ''} (${p ? p.Alcance : ''})?`, 'Eliminar pago');
}

/* ── Avances ───────────────────────────────────────────────────── */

/** Guarda TODO el corte de una vez: los alcances nuevos se agregan y los
 *  que ya tenían un dato en esa misma fecha se corrigen en su fila, para
 *  que digitar dos veces el mismo viernes no deje el corte duplicado. */
async function proyGuardarAvances() {
  if (!proyActual) { alert('Primero crea un proyecto.'); return; }
  const input = document.getElementById('proyFechaCorte');
  const corte = proyIso(input && input.value);
  if (!corte) { alert('Elige la fecha de corte.'); return; }

  const celdas = Array.from(document.querySelectorAll('#proyTablaCapturaBody [data-proy-captura]'));
  if (!celdas.length) { alert('No hay alcances que capturar.'); return; }

  const boton = document.getElementById('proyBtnGuardarAvances');
  if (boton) boton.disabled = true;
  try {
    const existentes = {};
    proyDatos.avances
      .filter(a => a.Proyecto === proyActual && proyIso(a.FechaCorte) === corte)
      .forEach(a => { existentes[String(a.Alcance || '').trim()] = a; });

    // Las correcciones se juntan y van en UNA sola petición: antes era una
    // por alcance, y un corte de diez frentes se comía diez de las sesenta
    // lecturas por minuto que Google reparte entre todos los operarios.
    const nuevas = [];
    const cambios = [];
    for (const celda of celdas) {
      const alcance = celda.getAttribute('data-proy-captura');
      const pct = Math.max(0, Math.min(100, proyNum(celda.value)));
      const obsEl = document.querySelector(`#proyTablaCapturaBody [data-proy-captura-obs="${CSS.escape(alcance)}"]`);
      const obs = obsEl ? obsEl.value : '';
      const ya = existentes[alcance];
      if (ya) {
        if (proyNum(ya.PctAvance) === pct && String(ya.Observacion || '') === obs) continue;
        ya.PctAvance = pct; ya.Observacion = obs;
        ya.Usuario = _proyUsuario(); ya.FechaRegistro = _proyAhora();
        cambios.push({ row: ya._row, valores: _proyFilaDeObjeto(PROY_SH.avances, ya), codigo: ya.Codigo });
      } else {
        nuevas.push({
          Codigo: _codigoConsecutivoUnico('AVA', proyDatos.avances.concat(nuevas), 5),
          Proyecto: proyActual, FechaCorte: corte, Alcance: alcance, PctAvance: pct,
          Observacion: obs, Usuario: _proyUsuario(), FechaRegistro: _proyAhora(),
        });
      }
    }

    if (!nuevas.length && !cambios.length) { _proyMsg('No hubo cambios que guardar.', 'ok'); return; }
    _proyMsg('Guardando…');
    // Primero las correcciones: si la hoja se movió, se aborta antes de
    // agregar nada, y el corte no queda a medias.
    await _proyEscribirFilas(PROY_SH.avances, cambios);
    if (nuevas.length) await _proyAppend(PROY_SH.avances, nuevas.map(o => _proyFilaDeObjeto(PROY_SH.avances, o)));
    await proyCargarTodo();
    _proyMsg(`Corte del ${proyFechaLarga(corte)} guardado (${nuevas.length} nuevos, ${cambios.length} corregidos).`, 'ok');
    proyRenderTodo();
  } catch (e) {
    _proyMsg(e.message, 'error');
    if (e.desfase) { await proyCargarTodo(); proyRenderTodo(); }
  } finally {
    if (boton) boton.disabled = false;
  }
}

function proyEditarAvance(row, campo, valor) {
  const limpio = campo === 'PctAvance' ? Math.max(0, Math.min(100, proyNum(valor))) : valor;
  return _proyEditarCampo(PROY_SH.avances, row, campo, limpio);
}

function proyBorrarAvance(row) {
  const a = proyDatos.avances.find(o => o._row === row);
  return _proyEliminarFila(PROY_SH.avances, row,
    `¿Eliminar el avance de ${a ? a.Alcance : ''} del corte ${a ? proyFechaLarga(proyIso(a.FechaCorte)) : ''}?`, 'Eliminar avance');
}
