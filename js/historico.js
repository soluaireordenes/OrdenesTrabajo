// Histórico por equipo y lectura del final de una hoja.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   MÓDULO: HISTÓRICO DE ÓRDENES POR EQUIPO
══════════════════════════════════════════════ */
let equipoHistoricoSeleccionado = null;

/** Se llama al entrar a la pestaña Histórico por Equipo */
async function inicializarPanelHistorico() {
  const listaEl = document.getElementById('histListaEquipos');
  listaEl.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text3);font-size:13px">Cargando equipos...</div>';
  try {
    await cargarOrdenes();
  } catch (e) {
    listaEl.innerHTML = '<div style="padding:18px;text-align:center;color:var(--danger);font-size:13px;display:flex;align-items:center;justify-content:center;gap:6px"><svg class="nav-icon icono-13-recto" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ' + esc(e.message) + '</div>';
    return;
  }
  equipoHistoricoSeleccionado = null;
  document.getElementById('histTituloEquipo').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line></svg> Selecciona un equipo';
  document.getElementById('histTablaOrdenes').innerHTML =
    '<div style="padding:20px;color:var(--text3);font-size:13px;text-align:center">Elige un equipo de la lista para ver su historial de órdenes.</div>';
  renderListaEquiposHistorico();
}

/** Alterna entre la vista de "Equipos" (histórico de órdenes) y la nueva
 *  vista de "Inventario de Equipos" (ficha de cada activo). */
/** "Equipos y técnicos de la operación" es para administradores (y para ver,
 *  sin cambiar nada, los editores): a un operario no le aparece en el
 *  selector. Se quita la opción (esconderla con CSS no sirve en el iPhone) y
 *  vuelve cuando entra un admin o un editor. */
function _histOpcionAgregarSegunRol() {
  const sel = document.getElementById('histSelectorVista');
  if (!sel) return;
  let op = sel.querySelector('option[value="agregar"]');
  if (puedeConfigurar()) {
    if (!op) { op = document.createElement('option'); op.value = 'agregar'; op.textContent = 'Equipos y técnicos de la operación'; sel.appendChild(op); }
    return;
  }
  if (!op) return;
  const estaba = sel.value === 'agregar';
  op.remove();
  if (estaba) { sel.value = 'equipos'; histCambiarVista(); }
}

function histCambiarVista() {
  const sel = document.getElementById('histSelectorVista');
  if (sel.value === 'agregar' && !puedeConfigurar()) sel.value = 'equipos';
  const vista = sel.value;
  document.getElementById('histVistaEquipos').style.display     = vista === 'equipos' ? 'block' : 'none';
  document.getElementById('histVistaInventario').style.display  = vista === 'inventario' ? 'block' : 'none';
  document.getElementById('histVistaHVD').style.display         = vista === 'hvd' ? 'block' : 'none';
  document.getElementById('histVistaAgregar').style.display     = vista === 'agregar' ? 'block' : 'none';
  if (vista === 'agregar') renderEquiposAgregados();
  if (vista === 'inventario') {
    _poblarSelectAnioInventarioEquipos();
    cargarInventarioEquipos();
  }
  if (vista === 'hvd') {
    hvdRenderListaEquipos();
  }
}

/** Llena el desplegable de Año con el rango pedido (2025 a 3025). */
function _poblarSelectAnioInventarioEquipos() {
  const sel = document.getElementById('ieobs_anio');
  if (!sel || sel.options.length) return; // ya está lleno, no repetir 1000 opciones cada vez
  const actual = new Date().getFullYear();
  let htmlTexto = '';
  for (let a = 2025; a <= 3025; a++) {
    htmlTexto += `<option value="${a}" ${a === actual ? 'selected' : ''}>${a}</option>`;
  }
  sel.innerHTML = htmlTexto;
}

/** Lee cualquier pestaña de la hoja de cálculo de la sede activa y la
 *  devuelve como una lista de objetos (clave = nombre de columna). */
async function leerHojaGenerica(nombre) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const resp = await fetch(base + '/values/' + encodeURIComponent(nombre + '!A:ZZ'), {
    headers: { Authorization: 'Bearer ' + googleAccessToken }
  });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
  // Si la lectura falla por cualquier otro motivo (permisos, límite de
  // peticiones, etc.) hay que avisar en vez de asumir silenciosamente que
  // la hoja está vacía — si no, datos que sí existen se ven como si se
  // hubieran "desaparecido" cada vez que esta lectura falla.
  if (!resp.ok) {
    const txt = await resp.text();
    let msg = 'Error ' + resp.status;
    try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('No se pudo leer la hoja ' + nombre + ': ' + msg);
  }
  const d = await resp.json();
  if (!d.values || d.values.length < 2) return [];
  const cols = d.values[0];
  return d.values.slice(1).map(row => _filaComoObjeto(cols, row));
}

// Caché en memoria (unos segundos) para lecturas que se repiten mucho al
// cambiar rápido de pestaña (HorasEquipos, el estado de los informes
// periódicos, PlanesMantenimiento) — sin esto, entrar a Registro, Horas de
// Mantenimiento, Programa 2026 e Informe Trimestral/Semestral/Anual
// seguidos vuelve a leer las mismas hojas una y otra vez, y agota la cuota
// de "Read requests per minute" de Sheets. Cualquier escritura sobre una
// de estas hojas invalida su entrada en la caché.
//
// El TTL es de 60 s y no de unos pocos segundos porque las dos rutas de
// escritura genéricas (appendHoja y _actualizarFilaPorClave/EnLote) borran
// la entrada de la hoja que tocan: los cambios que hace ESTE usuario se ven
// siempre al instante, sin esperar a que venza la caché. Lo único que puede
// quedar hasta 60 s desactualizado es un cambio hecho por OTRO usuario al
// mismo tiempo — y los reportes técnicos se llenan cada 4 horas, así que un
// minuto de desfase no cambia nada en pantalla. A cambio, moverse entre
// pestañas deja de gastar cuota de lectura de Sheets.
const _cacheLecturasHojas = {}; // { [hoja]: { data, timestamp } }
const CACHE_LECTURAS_TTL_MS = 60000;

/** Trae varias hojas en UNA peticion y las deja listas en la cache de
 *  lecturas, para que los leerHojaGenericaCacheada() que vengan despues no
 *  gasten una peticion cada uno.
 *
 *  Se usa al arrancar: los tres informes por horas leen sus hojas de
 *  estado, las horas de los equipos y las actividades configuradas, y eso
 *  sumado al resto del arranque acercaba al limite de 60 lecturas por
 *  minuto y por usuario de Sheets — que ademas se reparte entre todos los
 *  tecnicos si entran con la misma cuenta.
 *
 *  Si falla no pasa nada: cada quien hara su lectura como antes.
 */
async function _precargarHojasEnCache(nombres, colsPorHoja) {
  const pendientes = nombres.filter(n => {
    const c = _cacheLecturasHojas[n];
    return !(c && (Date.now() - c.timestamp) < CACHE_LECTURAS_TTL_MS);
  });
  if (!pendientes.length) return;
  let crudo;
  try {
    crudo = await _leerVariasHojasEnUnaPeticion(pendientes, colsPorHoja);
  } catch (e) {
    console.warn('No se pudieron precargar las hojas:', e.message);
    return;
  }
  // Misma forma que devuelve _leerHojaGenerica, para que quien lea despues
  // no note ninguna diferencia.
  pendientes.forEach(nombre => {
    const filas = crudo[nombre] || [];
    let data = [];
    if (filas.length >= 2) {
      const cols = filas[0];
      data = filas.slice(1).map((row, i) => _filaComoObjeto(cols, row, { _row: i + 2 }));
    }
    _cacheLecturasHojas[nombre] = { data, timestamp: Date.now() };
  });
}

async function leerHojaGenericaCacheada(nombre) {
  const c = _cacheLecturasHojas[nombre];
  if (c && (Date.now() - c.timestamp) < CACHE_LECTURAS_TTL_MS) return c.data;
  const data = await leerHojaGenerica(nombre);
  _cacheLecturasHojas[nombre] = { data, timestamp: Date.now() };
  return data;
}

/* ══════════════════════════════════════════════
   LEER SOLO EL FINAL DE UNA HOJA

   Las gráficas de cumplimiento del Cronograma leían las SEIS hojas de
   reportes enteras, de la primera fila a la última, cada vez que se abría
   el panel — y el filtro de fechas se aplicaba después, ya con todo
   descargado. Hoy son unos 55 KB por día de historia acumulada: a los seis
   meses son 10 MB por apertura, al año 20 y a los tres años 60. En los datos
   de la planta eso es cerca de un minuto de espera cada vez.

   El API de Sheets no sabe filtrar por valor, solo por rango de filas. Pero
   los reportes se agregan en orden, así que las fechas recientes están al
   final: pidiendo la cola alcanza. Si resulta que no se alcanzó a llegar
   hasta la fecha pedida —porque alguien cargó reportes atrasados y el orden
   no es perfecto— se pide más, y si aun así no cuadra se lee la hoja
   completa. Nunca se grafica con datos a medias.
══════════════════════════════════════════════ */

/** Cuántas filas tiene cada hoja del archivo, en una sola petición pequeña.
 *  Es el tamaño de la cuadrícula, no las filas llenas, pero como las filas
 *  se insertan al agregar, sigue de cerca a la realidad. Si se queda corto
 *  se lee de más (inofensivo) y si se pasa, la comprobación de abajo lo
 *  detecta. */
let _cacheFilasPorHoja = null;
async function _filasPorHoja() {
  if (_cacheFilasPorHoja && (Date.now() - _cacheFilasPorHoja.timestamp) < CACHE_LECTURAS_TTL_MS) {
    return _cacheFilasPorHoja.data;
  }
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const campos = 'sheets(properties(title,gridProperties(rowCount)))';
  const data = {};
  try {
    const r = await fetch(base + '?fields=' + encodeURIComponent(campos),
      { headers: { Authorization: 'Bearer ' + googleAccessToken } });
    if (r.ok) {
      const d = await r.json();
      (d.sheets || []).forEach(h => {
        const p = h.properties || {};
        data[p.title] = (p.gridProperties || {}).rowCount || 0;
      });
    }
  } catch (e) {
    // Sin esta medida no se puede pedir la cola, pero tampoco hay que
    // romper nada: quien llama se cae a leer la hoja entera, que es
    // exactamente lo que se hacía antes de este atajo.
    console.warn('No se pudo medir el tamaño de las hojas:', e.message);
  }
  _cacheFilasPorHoja = { data, timestamp: Date.now() };
  return data;
}

/** Filas vacías que pueden quedar al FINAL de una pestaña. La app agrega
 *  filas insertándolas (INSERT_ROWS), así que las 1.000 filas con que Google
 *  crea cada pestaña nueva se quedan para siempre debajo de los datos. Leer
 *  "las últimas N filas" sin contar con ellas caía en puro vacío, y quien
 *  llamaba terminaba bajando la hoja entera. Pedirlas de más no cuesta:
 *  Google no devuelve las filas vacías del final de un rango. */
const FILAS_VACIAS_AL_FINAL = 1000;

/** Las últimas `cuantas` filas de una hoja, más su encabezado, en UNA sola
 *  petición (batchGet con dos rangos). Devuelve objetos igual que
 *  _leerHojaGenerica, con su _row real. */
async function _leerColaDeHoja(nombre, cuantas) {
  const totales = (await _filasPorHoja())[nombre] || 0;
  // Fila 1 = encabezado, así que los datos empiezan en la 2.
  const inicio = Math.max(2, totales - cuantas - FILAS_VACIAS_AL_FINAL + 1);
  if (inicio <= 2) return { filas: await _leerHojaGenerica(nombre), completa: true };

  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const rangos = ['ranges=' + encodeURIComponent(nombre + '!A1:ZZ1'),
                  'ranges=' + encodeURIComponent(nombre + '!A' + inicio + ':ZZ')];
  const r = await fetch(base + '/values:batchGet?' + rangos.join('&'),
    { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!r.ok) throw new Error('No se pudo leer la hoja ' + nombre);
  const d = await r.json();
  const cols = ((d.valueRanges || [])[0] || {}).values?.[0] || [];
  const cuerpo = ((d.valueRanges || [])[1] || {}).values || [];
  if (!cols.length) return { filas: [], completa: true };

  const filas = cuerpo.map((row, i) => _filaComoObjeto(cols, row, { _row: inicio + i })).filter(o => Object.keys(o).some(k => k !== '_row' && o[k]));
  return { filas, completa: false };
}

/** Las columnas pedidas de las últimas `cuantas` filas de varias hojas, en
 *  una sola petición (más la de los encabezados, que se guardan). pedidos:
 *  [{ hoja, columnas }]. Devuelve { hoja: [{ columna: valor }] }. Una hoja
 *  que todavía no existe viene vacía. Una en la que ese tramo salió en blanco
 *  tiene más filas vacías al final que las previstas: se mide dónde terminan
 *  sus datos (una vez, con su primera columna) y se lee desde ahí. null: no
 *  se pudo saber (no tiene esas columnas). */
const _encabezadosLeidos = {}; // libro|hoja -> nombres de sus columnas
const _vaciasAlFinal = {};     // libro|hoja -> filas vacías al final, si pasan de las previstas
async function _leerColumnasRecientes(pedidos, cuantas) {
  const totales = await _filasPorHoja();
  if (!Object.keys(totales).length) throw new Error('no se pudo medir el tamaño de las hojas');
  const libro = GOOGLE_CONFIG.spreadsheetId;
  const pedir = async rangos => {
    const r = await fetch(SHEETS_API + '/v4/spreadsheets/' + libro + '/values:batchGet?' + rangos.map(x => 'ranges=' + encodeURIComponent(x)).join('&'),
      { headers: { Authorization: 'Bearer ' + googleAccessToken } });
    if (!r.ok) throw new Error('Error ' + r.status);
    return ((await r.json()).valueRanges || []).map(v => v.values || []);
  };
  const salida = Object.fromEntries(pedidos.map(p => [p.hoja, []]));
  const existen = pedidos.filter(p => totales[p.hoja] > 1);
  const sinEncabezado = existen.filter(p => !_encabezadosLeidos[libro + '|' + p.hoja]);
  if (sinEncabezado.length) {
    (await pedir(sinEncabezado.map(p => p.hoja + '!A1:ZZ1'))).forEach((v, i) => { if (v[0]?.length) _encabezadosLeidos[libro + '|' + sinEncabezado[i].hoja] = v[0]; });
  }
  const letra = (p, c) => { const i = (_encabezadosLeidos[libro + '|' + p.hoja] || []).indexOf(c); return i < 0 ? '' : numToCol(i); };
  const leer = async lista => {
    const rangos = lista.flatMap(p => {
      const inicio = Math.max(2, totales[p.hoja] - cuantas - (_vaciasAlFinal[libro + '|' + p.hoja] || FILAS_VACIAS_AL_FINAL) + 1);
      if (inicio > 2) salida[p.hoja].parcial = true;
      return p.columnas.filter(c => letra(p, c)).map(c => ({ hoja: p.hoja, columna: c, rango: `${p.hoja}!${letra(p, c)}${inicio}:${letra(p, c)}` }));
    });
    if (!rangos.length) return;
    (await pedir(rangos.map(x => x.rango))).forEach((valores, i) => {
      const { hoja, columna } = rangos[i];
      valores.forEach((v, fila) => { (salida[hoja][fila] = salida[hoja][fila] || {})[columna] = v[0] ?? ''; });
    });
  };
  await leer(existen);
  const enBlanco = existen.filter(p => salida[p.hoja].parcial && !salida[p.hoja].length && letra(p, p.columnas[0]));
  if (enBlanco.length) {
    const columnas = await pedir(enBlanco.map(p => `${p.hoja}!${letra(p, p.columnas[0])}2:${letra(p, p.columnas[0])}`));
    enBlanco.forEach((p, i) => { _vaciasAlFinal[libro + '|' + p.hoja] = Math.max(FILAS_VACIAS_AL_FINAL, totales[p.hoja] - 1 - columnas[i].length); });
    await leer(enBlanco.filter((p, i) => columnas[i].length));
    enBlanco.forEach((p, i) => { if (!columnas[i].length) salida[p.hoja].parcial = false; }); // no tiene ningún reporte
  }
  // Una columna puede venir más corta que otra: sin huecos.
  Object.keys(salida).forEach(k => { salida[k] = salida[k].parcial && !salida[k].length ? null : Array.from(salida[k], f => f || {}); });
  return salida;
}

/** Días entre dos fechas 'YYYY-MM-DD'. */
function _diasEntre(desde, hasta) {
  return Math.round((_fechaLocalDesdeString(hasta) - _fechaLocalDesdeString(desde)) / 86400000);
}

/** Las filas de una hoja de reportes que cubren el rango pedido, leyendo lo
 *  menos posible.
 *
 *  Se pide la cola con margen. Si la fila más vieja que llegó todavía es
 *  posterior a `desde`, falta historia — y ahí NO se tantea doblando: con lo
 *  que se acaba de leer ya se sabe cuántas filas trae esta hoja por día, así
 *  que se calcula de una cuántas faltan. Tantear salía caro: pedir un rango
 *  viejo llegó a bajar 32 MB en cuatro intentos fallidos, más de lo que
 *  costaba leer la hoja entera. Si la cuenta da que hace falta casi todo, se
 *  lee entera de una vez y listo. */
async function _leerReportesDelRango(nombre, desde, hasta) {
  const totales = (await _filasPorHoja())[nombre] || 0;
  // 60 filas por día es holgado: la hoja más cargada, la de compresores, hace
  // 42 (siete equipos por seis franjas). El piso de 200 cubre un solo día.
  const dias = Math.max(1, _diasEntre(desde, hasta) + 1);
  let cuantas = Math.max(200, dias * 60);

  for (let intento = 0; intento < 2; intento++) {
    if (cuantas >= totales) break;                 // no vale la pena la cola
    const { filas, completa } = await _leerColaDeHoja(nombre, cuantas);
    if (completa) return filas;

    const fechas = filas.map(f => _aIsoFecha(f.Fecha)).filter(Boolean).sort();
    // Cola vacía o sin fechas NO significa "no hay más atrás": el rowCount que
    // reporta Google es el tamaño de la CUADRÍCULA (1000 filas por defecto en
    // una hoja nueva), no cuántos reportes hay. Si la hoja tiene 150 reportes
    // en una cuadrícula de 1000, pedir "las últimas 200 filas" cae en filas
    // 801-1000, todas vacías — y el dashboard salía en blanco. En ese caso hay
    // que leer la hoja entera (los datos están arriba, no en la cola).
    if (!fechas.length) return await _leerHojaGenerica(nombre);
    const masVieja = fechas[0];
    if (masVieja <= desde) return filas;           // el rango quedó cubierto

    // No alcanzó: con lo leído se mide el ritmo real de esta hoja y se
    // calcula de una cuánto falta, en vez de ir doblando a ciegas.
    const diasLeidos  = Math.max(1, _diasEntre(masVieja, fechas[fechas.length - 1]) + 1);
    const filasPorDia = filas.length / diasLeidos;
    const diasFaltan  = Math.max(0, _diasEntre(desde, masVieja));
    cuantas = Math.ceil((filas.length + diasFaltan * filasPorDia) * 1.3) + 200;
  }
  return await _leerHojaGenerica(nombre);
}

/** La fecha de una fila como 'YYYY-MM-DD', venga como texto o como fecha de
 *  Sheets. */
function _aIsoFecha(v) {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = _fechaLocalDesdeString(s);
  return isNaN(d) ? '' : _isoLocal(d);
}

function _invalidarCacheHoja(nombre) {
  delete _cacheLecturasHojas[nombre];
  _olvidarEstadoReportes(nombre);
}

/** El campo Serial solo aplica a equipos de seguridad (extintores,
 *  arneses, escaleras...) — se muestra/oculta según el tipo elegido. */
function ieActualizarVisibilidadSerial() {
  const tipo = document.getElementById('ie_tipo').value;
  document.getElementById('ie_serial_wrap').style.display = tipo === 'seguridad' ? '' : 'none';
}

/** Registra los datos FIJOS de un equipo — una sola vez. Si la
 *  codificación ya existía, actualiza esa misma fila en vez de duplicarla
 *  (así uno puede corregir un dato sin crear un equipo repetido). */
async function registrarInventarioEquipo() {
  if (!esAdmin()) { alert('Solo un administrador puede registrar equipos.'); return; }
  const msg = document.getElementById('ieMsg');
  const codificacion = document.getElementById('ie_codificacion').value.trim();
  const equipo = document.getElementById('ie_equipo').value.trim();
  if (!codificacion || !equipo) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> La codificación y el nombre del equipo son obligatorios.'; return; }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    // Registrar con una codificación que ya existe REEMPLAZA los datos de
    // ese equipo (la hoja tiene una fila por codificación). Antes pasaba en
    // silencio; ahora se pregunta, por si fue un error al digitar.
    await asegurarHoja(SH.inventarioEquiposBase, INVENTARIO_EQUIPOS_BASE_COLS);
    const existente = (await leerHojaGenerica(SH.inventarioEquiposBase))
      .find(b => String(b.Codificacion || '').trim().toUpperCase() === codificacion.toUpperCase());
    if (existente && !(await confirmarAccion({
        titulo: `Ya hay un equipo con la codificación ${codificacion}`,
        texto: `${existente.Equipo || ''}${existente.Ubicacion ? ' (' + existente.Ubicacion + ')' : ''}.\n\n`
             + 'Si continúas, sus datos se reemplazan por los que acabas de escribir.',
        aceptar: 'Reemplazar datos', peligro: true }))) {
      msg.style.color = 'var(--text3)'; msg.textContent = 'No se guardó: la codificación ya existe.';
      return;
    }
    const tipo = document.getElementById('ie_tipo').value || 'operacion';
    await _actualizarFilaPorClave(SH.inventarioEquiposBase, INVENTARIO_EQUIPOS_BASE_COLS, 'Codificacion', codificacion, {
      Equipo: equipo,
      Marca: document.getElementById('ie_marca').value.trim(),
      DescripcionEspecifica: document.getElementById('ie_descripcion').value.trim(),
      Ubicacion: document.getElementById('ie_ubicacion').value.trim(),
      Tipo: tipo,
      Serial: tipo === 'seguridad' ? document.getElementById('ie_serial').value.trim() : '',
    });
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Equipo registrado correctamente.';
    ['ie_codificacion','ie_equipo','ie_marca','ie_descripcion','ie_ubicacion','ie_serial'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('ie_tipo').value = 'operacion';
    ieActualizarVisibilidadSerial();
    cargarInventarioEquipos();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

/** Agrega una observación de un año a un equipo YA REGISTRADO — no repite
 *  ningún dato fijo, solo referencia la codificación. */
async function agregarObservacionEquipo() {
  if (!esAdmin()) { alert('Solo un administrador puede agregar observaciones de equipos.'); return; }
  const msg = document.getElementById('ieObsMsg');
  const codificacion = document.getElementById('ieobs_codificacion').value;
  const anio = document.getElementById('ieobs_anio').value;
  const observaciones = document.getElementById('ieobs_observaciones').value.trim();
  if (!codificacion) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> Selecciona un equipo primero.'; return; }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    await asegurarHoja(SH.inventarioEquiposObs, INVENTARIO_EQUIPOS_OBS_COLS);
    await appendHoja(SH.inventarioEquiposObs, [[codificacion, anio, observaciones]]);
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Observación agregada correctamente.';
    document.getElementById('ieobs_observaciones').value = '';
    cargarInventarioEquipos();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

let _ieFilasCache = [];

/** Carga las 2 hojas (datos fijos + observaciones) y las une en el
 *  navegador por Codificación, para mostrar la tabla completa sin tener
 *  que repetir los datos fijos en cada observación guardada. */
async function cargarInventarioEquipos() {
  const cont = document.getElementById('ieTabla');
  cont.innerHTML = '<div class="texto-cargando">Cargando…</div>';
  try {
    await asegurarHoja(SH.inventarioEquiposBase, INVENTARIO_EQUIPOS_BASE_COLS);
    await asegurarHoja(SH.inventarioEquiposObs, INVENTARIO_EQUIPOS_OBS_COLS);
    const [base, obs] = await Promise.all([
      leerHojaGenerica(SH.inventarioEquiposBase),
      leerHojaGenerica(SH.inventarioEquiposObs),
    ]);

    // Llenar el desplegable de "Agregar Observación" con los equipos ya registrados
    const selEquipo = document.getElementById('ieobs_codificacion');
    const codActual = selEquipo.value;
    selEquipo.innerHTML = '<option value="">Selecciona un equipo ya registrado...</option>' +
      base.map(b => `<option value="${esc(b.Codificacion)}">${esc(b.Codificacion)} — ${esc(b.Equipo)}</option>`).join('');
    if (base.some(b => b.Codificacion === codActual)) selEquipo.value = codActual;

    // Unir cada observación con los datos fijos de su equipo
    const baseMap = new Map(base.map(b => [b.Codificacion, b]));
    _ieFilasCache = obs.map(o => {
      // Una observación de un equipo que ya no está en la base salía como
      // una fila vacía: se muestra con su codificación y el aviso.
      const b = baseMap.get(o.Codificacion) || { Codificacion: o.Codificacion, Equipo: 'Equipo ya no registrado' };
      return { ...b, Anio: o.Anio, Observaciones: o.Observaciones };
    });
    // Los equipos que aún no tienen ninguna observación también se muestran, con Año/Observaciones vacíos
    base.forEach(b => {
      if (!obs.some(o => o.Codificacion === b.Codificacion)) _ieFilasCache.push({ ...b, Anio: '', Observaciones: '' });
    });

    // Llenar el filtro de año solo con los años que realmente existen
    const selAnio = document.getElementById('ieFiltroAnio');
    const anioActual = selAnio.value;
    const anios = [...new Set(_ieFilasCache.map(f => f.Anio).filter(Boolean))].sort();
    selAnio.innerHTML = '<option value="">Todos los años</option>' + anios.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    if (anios.includes(anioActual)) selAnio.value = anioActual;

    ieAplicarFiltros();
  } catch (e) {
    cont.innerHTML = `<div class="error-carga"><svg class="nav-icon sin-encoger" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
  }
}

/** Filtra la tabla de equipos ya cargada por tipo y/o año, sin volver a
 *  pedirle nada a Google Sheets — instantáneo. */
function ieAplicarFiltros() {
  const tipo = document.getElementById('ieFiltroTipo').value;
  const anio = document.getElementById('ieFiltroAnio').value;
  let filas = _ieFilasCache;
  if (tipo) filas = filas.filter(f => (f.Tipo || 'operacion') === tipo);
  if (anio) filas = filas.filter(f => f.Anio === anio);
  _ieRenderTabla(filas);
}

function _ieRenderTabla(filas) {
  const cont = document.getElementById('ieTabla');
  if (!filas.length) { cont.innerHTML = _estadoVacio({ icono: 'buscar', titulo: 'No hay equipos para este filtro', detalle: 'Cambia el tipo o el año de arriba.', compacto: true }); return; }
  cont.innerHTML = `<table class="ie-table" style="table-layout:fixed;width:100%;min-width:0">
    <colgroup>
      <col style="width:10%"><col style="width:9%"><col style="width:8%"><col style="width:14%">
      <col style="width:9%"><col style="width:11%"><col style="width:9%"><col style="width:6%">
      <col style="width:24%">
    </colgroup>
    <thead><tr>
      <th style="white-space:normal">Equipo</th><th style="white-space:normal">Tipo</th><th style="white-space:normal">Marca</th><th style="white-space:normal">Descripción Específica</th>
      <th style="white-space:normal">Codificación</th><th style="white-space:normal">Ubicación</th><th style="white-space:normal">Serial</th><th style="white-space:normal">Año</th>
      <th style="white-space:normal">Observaciones</th>
    </tr></thead><tbody>` +
    filas.map(f => `<tr>
      <td><strong>${esc(f.Equipo)}</strong></td>
      <td>${(f.Tipo || 'operacion') === 'seguridad' ? '<span class="badge" style="background:var(--estado-alerta-bg);color:var(--estado-alerta-tx)">Otros equipos</span>' : '<span class="badge" style="background:var(--estado-info-bg);color:var(--estado-info-tx)">Operación</span>'}</td>
      <td>${esc(f.Marca)}</td>
      <td>${esc(f.DescripcionEspecifica)}</td>
      <td>${esc(f.Codificacion)}</td>
      <td>${esc(f.Ubicacion)}</td>
      <td>${esc(f.Serial)}</td>
      <td>${esc(f.Anio) || '<span class="tenue">— sin observaciones aún —</span>'}</td>
      <td style="white-space:pre-wrap;word-break:break-word">${esc(f.Observaciones)}</td>
    </tr>`).join('') + `</tbody></table>`;
}
