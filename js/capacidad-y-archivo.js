// Capacidad de las hojas y archivo anual.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CAPACIDAD DE LAS HOJAS (menú lateral, solo admin)
   Google admite hasta 10 millones de celdas por archivo y cuenta TODA la
   cuadrícula de cada pestaña (filas × columnas), también las vacías. Esta
   ventana mide los archivos de la sede —operaciones, inventario y
   proyectos— para saber con tiempo cuándo toca archivar los años cerrados.
══════════════════════════════════════════════ */
const LIMITE_CELDAS_SHEETS = 10000000;
// Encabezados en los que se busca la fecha del primer registro de cada
// pestaña, para medir a qué ritmo crece.
const COLUMNAS_FECHA_CAPACIDAD = ['Fecha', 'FechaRegistro', 'FechaHora', 'FechaCreacion', 'Timestamp'];

function _rangoA1(pestana, celdas) { return "'" + String(pestana).replace(/'/g, "''") + "'!" + celdas; }

function _fmtCeldas(n) {
  return n >= 1000000
    ? (n / 1000000).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' millones'
    : Math.round(n).toLocaleString('es-CO');
}

/** Mide un archivo: cuadrícula de cada pestaña (lo que cuenta Google), hasta
 *  dónde llegan los datos y la fecha del primer registro. Dos lecturas
 *  livianas por cada 15 pestañas: el encabezado con la primera fila, y la
 *  columna A de las últimas filas para ver dónde terminan los datos. */
async function _medirArchivoSheets(spreadsheetId) {
  const base = SHEETS_API + '/v4/spreadsheets/' + spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken };
  const campos = 'properties.title,sheets(properties(title,gridProperties(rowCount,columnCount)))';
  const r = await fetch(base + '?fields=' + encodeURIComponent(campos), { headers: hdrs });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!r.ok) throw new Error('Google respondió ' + r.status);
  const meta = await r.json();
  const pestanas = (meta.sheets || []).map(h => {
    const p = h.properties || {}, g = p.gridProperties || {};
    return { nombre: p.title || '', filas: g.rowCount || 0, columnas: g.columnCount || 0, conDatos: null, primeraFecha: '' };
  });
  // "Config" guarda la clave de la sede: no se lee, solo se cuenta.
  const aLeer = pestanas.filter(t => t.nombre.toLowerCase() !== 'config' && t.filas > 0);
  for (let i = 0; i < aLeer.length; i += 15) {
    const grupo = aLeer.slice(i, i + 15);
    const rangos = [];
    grupo.forEach(t => {
      t._desde = Math.max(1, t.filas - FILAS_VACIAS_AL_FINAL);
      rangos.push(_rangoA1(t.nombre, '1:2'), _rangoA1(t.nombre, 'A' + t._desde + ':A' + t.filas));
    });
    try {
      const resp = await fetch(base + '/values:batchGet?' + rangos.map(x => 'ranges=' + encodeURIComponent(x)).join('&'), { headers: hdrs });
      if (!resp.ok) continue; // la medida igual sirve; solo faltan las filas con datos y el ritmo
      const vr = (await resp.json()).valueRanges || [];
      grupo.forEach((t, j) => {
        const [encabezados = [], primera = []] = vr[2 * j]?.values || [];
        const col = COLUMNAS_FECHA_CAPACIDAD.map(c => encabezados.indexOf(c)).find(k => k >= 0);
        t.primeraFecha = col !== undefined ? _aIsoFecha(primera[col]) : '';
        const colA = vr[2 * j + 1]?.values || [];
        // Última fila con algo en la columna A (null: los datos terminan antes de la ventana leída).
        t.conDatos = colA.length ? t._desde + colA.length - 1 : (t._desde === 1 ? 0 : null);
      });
    } catch (e) {
      console.warn('Capacidad: no se pudo leer el detalle de', spreadsheetId, e.message);
    }
  }

  const hoy = _isoLocal(new Date());
  let usadas = 0, vacias = 0, porDia = 0;
  pestanas.forEach(t => {
    t.celdas = t.filas * t.columnas;
    usadas += t.celdas;
    if (t.conDatos !== null) vacias += Math.max(0, t.filas - Math.max(t.conDatos, 1)) * t.columnas;
    // Ritmo: filas con datos repartidas en los días desde el primer registro
    // (con menos de dos semanas de historia el promedio no dice nada).
    const dias = t.primeraFecha ? _diasEntre(t.primeraFecha, hoy) + 1 : 0;
    if (dias >= 14 && t.conDatos > 1) porDia += (t.conDatos - 1) * t.columnas / dias;
  });
  pestanas.sort((a, b) => b.celdas - a.celdas);
  return { titulo: meta.properties?.title || '', pestanas, usadas, vacias, porDia };
}

/** La tarjeta de un archivo ya medido. */
function _htmlCapacidadArchivo(nombre, m) {
  const pct = m.usadas / LIMITE_CELDAS_SHEETS * 100;
  const nivel = pct >= 70 ? { clase: 'alto', texto: 'Archivar pronto' } : pct >= 50 ? { clase: 'vigilar', texto: 'Vigilar' } : { clase: 'ok', texto: 'Holgado' };
  const pctTxt = pct.toLocaleString('es-CO', { maximumFractionDigits: pct < 10 ? 1 : 0 });
  let ritmo;
  const meta80 = LIMITE_CELDAS_SHEETS * 0.8;
  if (m.usadas >= meta80) {
    ritmo = 'Ya pasó del 80%: conviene pasar los años cerrados a un archivo de histórico.';
  } else if (m.porDia >= 1) {
    const dias = (meta80 - m.usadas) / m.porDia;
    const llega = new Date(); llega.setDate(llega.getDate() + Math.round(dias));
    const meses = Math.round(dias / 30.4);
    const cuando = meses >= 24 ? `unos ${Math.round(meses / 12)} años` : meses >= 2 ? `unos ${meses} meses` : 'menos de dos meses';
    ritmo = `Crece unas ${_fmtCeldas(m.porDia)} celdas por día. ` + (meses > 120
      ? 'A este ritmo no llegaría al 80% en los próximos 10 años.'
      : `A este ritmo llegaría al 80% en ${llega.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })} (en ${cuando}).`);
  } else {
    ritmo = 'Todavía no hay historia suficiente para calcular a qué ritmo crece.';
  }
  const vaciasTxt = m.vacias >= 1000
    ? `<li>${_fmtCeldas(m.vacias)} de esas celdas (${Math.round(m.vacias / Math.max(m.usadas, 1) * 100)}%) son filas vacías que quedaron al final de las pestañas.</li>` : '';
  const top = m.pestanas.slice(0, 6);
  const resto = m.pestanas.length - top.length;
  return `<div class="cap-archivo">
    <div class="cap-cab">
      <div style="min-width:0">
        <div class="cap-titulo">${esc(nombre)}</div>
        ${m.titulo ? `<div class="cap-sub">${esc(m.titulo)}</div>` : ''}
      </div>
      <span class="cap-chip ${nivel.clase}">${nivel.texto}</span>
    </div>
    <div class="cap-numero"><b>${_fmtCeldas(m.usadas)}</b> de 10 millones de celdas · <b>${pctTxt}%</b></div>
    <div class="cap-barra ${nivel.clase}" role="progressbar" aria-label="Celdas usadas de ${esc(nombre)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span style="width:${Math.min(100, Math.max(pct, 0.5))}%"></span></div>
    <ul class="cap-datos"><li>${ritmo}</li>${vaciasTxt}</ul>
    <div class="desplazable">
      <table class="cap-tabla">
        <thead><tr><th>Pestaña</th><th class="cap-filas">Filas con datos</th><th class="cap-columnas">Columnas</th><th>Celdas</th><th title="Parte del archivo que ocupa la pestaña">%</th></tr></thead>
        <tbody>${top.map(t => `<tr>
          <td>${esc(t.nombre)}</td>
          <td class="cap-filas">${t.conDatos !== null ? Math.max(0, t.conDatos - 1).toLocaleString('es-CO') : '—'}</td>
          <td class="cap-columnas">${t.columnas.toLocaleString('es-CO')}</td>
          <td>${_fmtCeldas(t.celdas)}</td>
          <td>${Math.round(t.celdas / Math.max(m.usadas, 1) * 100)}%</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    ${resto > 0 ? `<div class="cap-sub mt-6">Y ${resto} ${resto === 1 ? 'pestaña más' : 'pestañas más'}, más livianas.</div>` : ''}
  </div>`;
}

async function abrirCapacidadHojas() {
  if (!esAdmin()) { alert('Solo un administrador puede ver la capacidad de las hojas.'); return; }
  if (!googleAccessToken) { alert('Debes iniciar sesión primero.'); return; }
  const sede = OPERACIONES[operacionActual]?.nombre || operacionActual;
  const archivos = [{ nombre: 'Operaciones — ' + sede, id: GOOGLE_CONFIG.spreadsheetId }];
  try { archivos.push({ nombre: 'Inventario — ' + sede, id: _invSpreadsheetId(operacionActual) }); } catch (_) { /* sede sin inventario */ }
  archivos.push({ nombre: 'Proyectos (todas las sedes)', id: PROY_SPREADSHEET_ID });

  document.getElementById('capacidadOverlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'capacidadOverlay';
  overlay.className = 'ventana-fondo arriba';
  overlay.innerHTML = `
    <div role="dialog" aria-modal="true" aria-labelledby="capacidadTitulo" class="ventana-caja" style="max-width:760px;margin:auto">
      <div class="cabecera-ventana">
        <span id="capacidadTitulo">Capacidad de las hojas</span>
        <button type="button" class="ventana-cerrar" data-onclick="_quitarElemento('capacidadOverlay')" aria-label="Cerrar">✕</button>
      </div>
      <div class="relleno-18-20">
        <p class="cap-sub parrafo-intro">Google admite hasta 10 millones de celdas por archivo y cuenta todas las celdas de cada pestaña, también las vacías. Cuando un archivo pase del 70%, conviene pasar los años cerrados a un archivo de histórico.</p>
        ${archivos.map((a, i) => `<div id="capArchivo${i}" class="cap-archivo"><div class="cap-titulo">${esc(a.nombre)}</div><div class="cap-sub mt-6">Midiendo…</div></div>`).join('')}
        ${_htmlArchivoAnual()}
      </div>
    </div>`;
  overlay.addEventListener('click', ev => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
  _prepararArchivoAnual();

  await Promise.all(archivos.map(async (a, i) => {
    let htmlTexto;
    try { htmlTexto = _htmlCapacidadArchivo(a.nombre, await _medirArchivoSheets(a.id)); }
    catch (e) { htmlTexto = `<div class="cap-archivo"><div class="cap-titulo">${esc(a.nombre)}</div><div class="cap-sub" style="margin-top:6px;color:var(--danger)">No se pudo medir: ${esc(e.message)}</div></div>`; }
    const cont = document.getElementById('capArchivo' + i);
    if (cont) cont.outerHTML = htmlTexto;
  }));
}

/* ══════════════════════════════════════════════
   ARCHIVO ANUAL (auditoría D-02; solo admin, dentro de Capacidad)

   Las pestañas que crecen todos los días (registros del cronograma, los
   reportes técnicos, las entregas de turno, el inventario de herramienta)
   se leen completas cada vez que se abren: con los años se vuelven lentas
   en datos móviles y se acercan al límite de Google. Aquí un administrador
   lleva cada año ya cerrado a una hoja de histórico de la sede (una
   pestaña "<Pestaña> <año>" por cada una), y lo quita de la hoja del día a
   día. Es seguro cortarlo o repetirlo:
     1. Copia al histórico solo las filas que aún no estén allá.
     2. Lee el histórico y comprueba que estén TODAS. Si no, no borra nada.
     3. Vuelve a leer la pestaña original: si cambió mientras tanto, no
        borra (lo copiado queda; al repetir, no se copia dos veces).
     4. Borra esas filas de abajo hacia arriba y deja constancia en la
        pestaña ArchivoAnual (quién, cuándo, cuántas filas y a dónde).
   Las pestañas solo agregan filas al final, así que borrar las viejas no
   afecta lo que se guarde después; lo único que se escribe por número de
   fila ("Eliminada") comprueba antes el código (_marcarFilaEliminada).
══════════════════════════════════════════════ */
const PESTANAS_ARCHIVABLES = [
  ['cronogramaRegistros', 'Registros del cronograma'],
  ['reporteCompresores', 'Reporte de compresores'], ['reporteSecadores', 'Reporte de secadores'],
  ['reporteDrycoolers', 'Reporte de drycoolers'], ['reporteDecorado', 'Reporte de equipos de decorado'],
  ['reporteEmergencia', 'Reporte de equipos de emergencia'], ['reportePresionDrycooler', 'Presión de drycoolers'],
  ['reporteMaquinasFormacion', 'Máquinas de formación'], ['entregaTurno', 'Entrega de turno'],
  ['entregaTurnoSala', 'Entrega de turno de la sala'], ['inventarioHerramienta', 'Inventario de herramienta'],
];
const HOJA_ARCHIVO_ANUAL = 'ArchivoAnual';
const ARCHIVO_ANUAL_COLS = ['FechaHora', 'Pestana', 'Anio', 'Filas', 'Destino', 'ArchivadoPor'];
const _ARCHIVO_LOTE_FILAS = 500;      // filas por escritura al histórico
const _ARCHIVO_LOTE_BORRADOS = 100;   // bloques de filas por cada borrado

function _htmlArchivoAnual() {
  return `<div class="cap-archivo" id="capArchivoAnual">
    <div class="cap-titulo">Archivo anual</div>
    <p class="cap-sub" style="margin:6px 0 10px">Lleva los años ya cerrados de las pestañas que más crecen a una hoja de histórico de la sede y los quita de aquí. La app queda más liviana; ese año deja de verse en Reportes, Variables y los informes, pero sigue completo en el histórico. Primero copia y comprueba la copia: si algo falla, no borra nada.</p>
    <p class="cap-sub" style="margin:0 0 10px">Hoja de histórico: crea una hoja de Google vacía (por ejemplo "Histórico ${esc(OPERACIONES[operacionActual]?.nombre || 'sede')}"), compártela como Editor con la misma cuenta que las demás hojas del sistema y pega aquí su enlace.</p>
    <div class="field" style="margin-bottom:8px"><label for="archDestino">Enlace de la hoja de histórico</label>
      <input id="archDestino" type="url" autocomplete="off" placeholder="https://docs.google.com/spreadsheets/d/…"></div>
    <button type="button" class="btn btn-ghost" id="archRevisar" data-onclick="revisarArchivoAnual()">Ver qué se puede archivar</button>
    <div id="archLista" class="mt-10"></div>
  </div>`;
}

/** El ID de una hoja de Google a partir de su enlace (o del ID solo). */
function _idHojaGoogle(texto) {
  const t = String(texto || '').trim();
  const m = t.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/) || t.match(/^([A-Za-z0-9_-]{20,100})$/);
  return m ? m[1] : '';
}

async function _pedirSheets(url, opciones) {
  const resp = await fetch(url, { ...(opciones || {}), headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' } });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  return resp;
}

/** Pestañas de un libro: nombre → sheetId. */
async function _pestanasDeLibro(libro) {
  const resp = await _pedirSheets(SHEETS_API + '/v4/spreadsheets/' + libro + '?fields=' + encodeURIComponent('sheets.properties(sheetId,title)'));
  if (!resp.ok) throw new Error(resp.status === 403 || resp.status === 404
    ? 'no se pudo abrir la hoja de histórico: revisa el enlace y que esté compartida como Editor con la cuenta del sistema'
    : 'Google respondió ' + resp.status);
  const datos = await resp.json();
  return Object.fromEntries((datos.sheets || []).map(h => [h.properties.title, h.properties.sheetId]));
}

/** Todas las filas de una pestaña, encabezado incluido (como texto). */
async function _valoresDePestana(libro, pestana) {
  const resp = await _pedirSheets(SHEETS_API + '/v4/spreadsheets/' + libro + '/values/' + encodeURIComponent(_rangoA1(pestana, 'A:ZZ')));
  if (!resp.ok) throw new Error('no se pudo leer ' + pestana + ' (Google respondió ' + resp.status + ')');
  return ((await resp.json()).values || []).map(f => f.map(v => String(v ?? '')));
}

/** La fila con el ancho del encabezado, para comparar filas como texto
 *  (Google no devuelve las celdas vacías del final). */
const _filaComoClave = (fila, ancho) => JSON.stringify(Array.from({ length: ancho }, (_, k) => String(fila[k] ?? '')));

/** Las filas de un año: su posición en la pestaña (0 = encabezado) y su
 *  contenido. El año sale de la columna Fecha (o FechaRegistro); las filas
 *  sin fecha legible no se archivan nunca. */
function _filasDelAnio(valores, anio) {
  const encabezado = valores[0] || [];
  let iFecha = encabezado.indexOf('Fecha');
  if (iFecha < 0) iFecha = encabezado.indexOf('FechaRegistro');
  if (iFecha < 0) return [];
  const filas = [];
  for (let i = 1; i < valores.length; i++) {
    if (_aIsoFecha(valores[i][iFecha]).slice(0, 4) === String(anio)) filas.push({ i, fila: valores[i] });
  }
  return filas;
}

/** Cuántas filas hay de cada año ya cerrado en una pestaña. */
function _aniosCerrados(valores) {
  const encabezado = valores[0] || [];
  let iFecha = encabezado.indexOf('Fecha');
  if (iFecha < 0) iFecha = encabezado.indexOf('FechaRegistro');
  const actual = new Date().getFullYear(), cuenta = {};
  if (iFecha < 0) return cuenta;
  for (let i = 1; i < valores.length; i++) {
    const anio = Number(_aIsoFecha(valores[i][iFecha]).slice(0, 4));
    if (anio && anio < actual) cuenta[anio] = (cuenta[anio] || 0) + 1;
  }
  return cuenta;
}

/** Lleva las filas de un año de una pestaña al histórico (ver el
 *  encabezado de esta sección). Devuelve cuántas copió y cuántas quitó. */
async function _archivarAnio(pestana, anio, destino) {
  const origen = GOOGLE_CONFIG.spreadsheetId;
  if (!destino || destino === origen) throw new Error('falta la hoja de histórico (y no puede ser esta misma hoja)');
  const valores = await _valoresDePestana(origen, pestana);
  const delAnio = _filasDelAnio(valores, anio);
  if (!delAnio.length) return { copiadas: 0, quitadas: 0 };
  const encabezado = valores[0];
  const ancho = encabezado.length;
  const base = SHEETS_API + '/v4/spreadsheets/';

  // La pestaña del histórico, con el mismo encabezado.
  const pestanaDestino = pestana + ' ' + anio;
  const enDestinoIds = await _pestanasDeLibro(destino);
  if (!(pestanaDestino in enDestinoIds)) {
    const r = await _pedirSheets(base + destino + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title: pestanaDestino } } }] }) });
    if (!r.ok) throw new Error('no se pudo crear la pestaña ' + pestanaDestino + ' en el histórico (Google respondió ' + r.status + ')');
  }
  let enDestino = await _valoresDePestana(destino, pestanaDestino);
  if (!enDestino.length) {
    const r = await _pedirSheets(base + destino + '/values/' + encodeURIComponent(_rangoA1(pestanaDestino, 'A1')) + '?valueInputOption=RAW', { method: 'PUT', body: JSON.stringify({ values: [encabezado] }) });
    if (!r.ok) throw new Error('no se pudo escribir en el histórico (Google respondió ' + r.status + ')');
    enDestino = [encabezado];
  } else if (_filaComoClave(enDestino[0], ancho) !== _filaComoClave(encabezado, ancho)) {
    throw new Error('la pestaña ' + pestanaDestino + ' del histórico tiene otras columnas; renómbrala y vuelve a intentar');
  }

  // 1. Copiar solo lo que no esté ya allá (un intento anterior cortado no
  //    se repite). Se cuentan repetidas: dos filas iguales son dos filas.
  const yaEstan = new Map();
  enDestino.slice(1).forEach(f => { const k = _filaComoClave(f, ancho); yaEstan.set(k, (yaEstan.get(k) || 0) + 1); });
  const faltan = [];
  delAnio.forEach(({ fila }) => {
    const k = _filaComoClave(fila, ancho);
    if (yaEstan.get(k)) yaEstan.set(k, yaEstan.get(k) - 1);
    else faltan.push(JSON.parse(k));
  });
  for (let k = 0; k < faltan.length; k += _ARCHIVO_LOTE_FILAS) {
    const r = await _pedirSheets(base + destino + '/values/' + encodeURIComponent(_rangoA1(pestanaDestino, 'A:' + numToCol(ancho - 1))) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
      { method: 'POST', body: JSON.stringify({ values: faltan.slice(k, k + _ARCHIVO_LOTE_FILAS) }) });
    if (!r.ok) throw new Error('la copia al histórico se cortó (Google respondió ' + r.status + '). No se borró nada; al volver a intentar sigue donde quedó.');
  }

  // 2. Comprobar que estén todas en el histórico.
  const copia = new Map();
  (await _valoresDePestana(destino, pestanaDestino)).slice(1).forEach(f => { const k = _filaComoClave(f, ancho); copia.set(k, (copia.get(k) || 0) + 1); });
  for (const { fila } of delAnio) {
    const k = _filaComoClave(fila, ancho);
    if (!copia.get(k)) throw new Error('no se pudo comprobar la copia en el histórico. No se borró nada.');
    copia.set(k, copia.get(k) - 1);
  }

  // 3. La pestaña original tiene que seguir igual para borrar por número de fila.
  const ahora = _filasDelAnio(await _valoresDePestana(origen, pestana), anio);
  if (ahora.length !== delAnio.length || ahora.some((f, k) => f.i !== delAnio[k].i || _filaComoClave(f.fila, ancho) !== _filaComoClave(delAnio[k].fila, ancho))) {
    throw new Error('la pestaña cambió mientras se copiaba. Lo copiado quedó en el histórico; vuelve a intentar y se quitará sin copiarlo otra vez.');
  }

  // 4. Borrar de abajo hacia arriba, por bloques de filas seguidas: así
  //    cada borrado no corre las filas que faltan por borrar.
  const sheetId = (await _pestanasDeLibro(origen))[pestana];
  const bloques = [];
  delAnio.forEach(({ i }) => {
    const ultimo = bloques[bloques.length - 1];
    if (ultimo && ultimo.fin === i) ultimo.fin = i + 1; else bloques.push({ ini: i, fin: i + 1 });
  });
  bloques.reverse();
  for (let k = 0; k < bloques.length; k += _ARCHIVO_LOTE_BORRADOS) {
    const requests = bloques.slice(k, k + _ARCHIVO_LOTE_BORRADOS)
      .map(b => ({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: b.ini, endIndex: b.fin } } }));
    const r = await _pedirSheets(base + origen + ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }) });
    if (!r.ok) throw new Error('se copió todo al histórico pero no se pudieron quitar las filas de aquí (Google respondió ' + r.status + '). Vuelve a intentar.');
  }
  _invalidarCacheHoja(pestana);

  // Constancia: quién, cuándo, cuántas filas y a dónde.
  try {
    const cols = await asegurarHoja(HOJA_ARCHIVO_ANUAL, ARCHIVO_ANUAL_COLS);
    const fila = { FechaHora: new Date().toISOString(), Pestana: pestana, Anio: String(anio), Filas: String(delAnio.length), Destino: destino,
      ArchivadoPor: currentUser?.name || currentUser?.email || '' };
    await appendHoja(HOJA_ARCHIVO_ANUAL, [cols.map(c => fila[c] ?? '')]);
  } catch (e) { console.warn('Archivo anual: no se pudo dejar la constancia:', e.message); }
  return { copiadas: faltan.length, quitadas: delAnio.length };
}

/** Al abrir Capacidad: la hoja de histórico que se usó la última vez. */
async function _prepararArchivoAnual() {
  try {
    const registro = await _leerHojaGenerica(HOJA_ARCHIVO_ANUAL);
    const ultimo = registro.filter(f => f.Destino).pop();
    const campo = document.getElementById('archDestino');
    if (ultimo && campo && !campo.value) campo.value = 'https://docs.google.com/spreadsheets/d/' + ultimo.Destino + '/edit';
  } catch (_) { /* todavía no se ha archivado nada en esta sede */ }
}

/** Lista, por pestaña, los años cerrados que se pueden archivar. */
async function revisarArchivoAnual() {
  if (!esAdmin()) { alert('Solo un administrador puede archivar.'); return; }
  const lista = document.getElementById('archLista');
  lista.innerHTML = '<div class="cap-sub">Revisando las pestañas…</div>';
  try {
    const existentes = await _pestanasDeLibro(GOOGLE_CONFIG.spreadsheetId);
    const filas = [];
    for (const [clave, nombre] of PESTANAS_ARCHIVABLES) {
      const pestana = SH[clave];
      if (!(pestana in existentes)) continue;
      const anios = _aniosCerrados(await _valoresDePestana(GOOGLE_CONFIG.spreadsheetId, pestana));
      Object.keys(anios).sort().forEach(anio => filas.push({ pestana, nombre, anio, n: anios[anio] }));
    }
    if (!filas.length) {
      lista.innerHTML = `<div class="cap-sub">No hay años cerrados por archivar: todo es de ${new Date().getFullYear()}.</div>`;
      return;
    }
    lista.innerHTML = `<table class="tabla-datos tabla-simple">
      <thead><tr class="fila-cab"><th style="padding:7px 10px;text-align:left">Pestaña</th><th style="padding:7px 10px;text-align:left">Año</th><th style="padding:7px 10px;text-align:right">Filas</th><th class="celda"><span class="solo-lector">Acciones</span></th></tr></thead>
      <tbody>${filas.map(f => `<tr class="fila-borde">
        <td class="celda">${esc(f.nombre)}</td><td class="celda">${esc(f.anio)}</td>
        <td style="padding:7px 10px;text-align:right;font-variant-numeric:tabular-nums">${f.n.toLocaleString('es-CO')}</td>
        <td style="padding:7px 10px;text-align:right"><button type="button" class="btn btn-ghost btn-sm" data-onclick="archivarAnioPestana(${_jsArg(f.pestana)}, ${_jsArg(f.nombre)}, ${Number(f.anio)}, this)">Archivar ${esc(f.anio)}</button></td>
      </tr>`).join('')}</tbody></table>`;
  } catch (e) {
    lista.innerHTML = `<div class="cap-sub texto-peligro">No se pudo revisar: ${esc(e.message)}</div>`;
  }
}

async function archivarAnioPestana(pestana, nombre, anio, boton) {
  if (!esAdmin()) { alert('Solo un administrador puede archivar.'); return; }
  const destino = _idHojaGoogle(document.getElementById('archDestino')?.value);
  if (!destino) { aviso('Pega primero el enlace de la hoja de histórico de la sede.', 'advertencia'); document.getElementById('archDestino')?.focus(); return; }
  if (destino === GOOGLE_CONFIG.spreadsheetId) { aviso('La hoja de histórico tiene que ser otra, no la de esta sede.', 'advertencia'); return; }
  if (!(await confirmarAccion({
    titulo: `¿Archivar ${anio} de ${nombre}?`,
    texto: `Se copia ${anio} a la pestaña "${pestana} ${anio}" de la hoja de histórico, se comprueba la copia y solo entonces se quita de aquí. Ese año deja de verse en la app; sigue completo en el histórico. Hazlo cuando nadie esté registrando en esta pestaña.`,
    aceptar: 'Archivar' }))) return;
  const texto = boton ? boton.textContent : '';
  if (boton) { boton.disabled = true; boton.textContent = 'Archivando…'; }
  try {
    const r = await _archivarAnio(pestana, anio, destino);
    aviso(`${nombre}: ${r.quitadas.toLocaleString('es-CO')} fila(s) de ${anio} quedaron en el histórico y salieron de aquí.`, 'exito');
    await revisarArchivoAnual();
  } catch (e) {
    aviso('No se archivó: ' + e.message, 'error');
    if (boton) { boton.disabled = false; boton.textContent = texto; }
  }
}

// Cachés en memoria (viven mientras dure la sesión del navegador, se
// pierden al recargar) para dos llamadas que asegurarHoja() repite
// constantemente aunque casi nunca cambian dentro de una sesión: la lista
// de hojas que existen en el spreadsheet, y los encabezados ya
// confirmados de cada hoja. Sin esto, cada operación que toca varias
// hojas (ej. generar varias órdenes automáticas de una vez porque varios
// equipos cruzaron su intervalo al mismo tiempo) repetía estas dos
// lecturas por cada hoja tocada en cada una de esas operaciones,
// multiplicando peticiones y agotando la cuota por minuto sin que los
// datos realmente hubieran cambiado.
let _hojasExistentesCache = null; // Set<string> | null
const _cacheEncabezadosHoja = {}; // { [hoja]: string[] }

// Los cachés de arriba solo sirven DESPUÉS de que la primera petición
// termina. Cuando varias partes arrancan a la vez (los tres generadores de
// órdenes corren en paralelo), todas encuentran el caché vacío y todas
// salen a pedir lo mismo: se medían 3 lecturas idénticas de
// "HorasEquipos!A1:D1" y otras 3 de "InformeActividades!A1:F1" en un solo
// arranque. Guardando también la promesa EN VUELO, la segunda y la tercera
// se cuelgan de la petición que ya va en camino en vez de abrir la suya.
// Importa porque todos los operarios comparten un mismo usuario de Google
// y, con él, la misma cuota de lecturas por minuto.
let _hojasExistentesEnVuelo = null;   // Promise<Set<string>> | null
const _asegurarHojaEnVuelo = {};      // { [hoja]: Promise<string[]> }

// ── Helper: crear hoja si no existe ──
async function crearHojaSiNoExiste(nombre, columnas = 0) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  if (!_hojasExistentesCache) {
    // Leer metadata del spreadsheet para ver qué hojas existen. Una sola
    // lectura aunque entren diez llamadas a la vez: las que lleguen
    // mientras va en camino esperan la misma promesa.
    if (!_hojasExistentesEnVuelo) {
      _hojasExistentesEnVuelo = (async () => {
        const metaR = await fetch(base + '?fields=sheets.properties.title', { headers: hdrs });
        const meta  = await metaR.json();
        return new Set((meta.sheets || []).map(s => s.properties.title));
      })().finally(() => { _hojasExistentesEnVuelo = null; });
    }
    // Si falla, el caché queda en null y la próxima llamada lo reintenta.
    _hojasExistentesCache = await _hojasExistentesEnVuelo;
  }
  if (_hojasExistentesCache.has(nombre)) return; // ya existe
  // Crear la hoja. Google la hace de 26 columnas: si lleva más, se pide así.
  const ancho = columnas > 26 ? { gridProperties: { rowCount: 1000, columnCount: columnas } } : {};
  const resp = await fetch(base + ':batchUpdate', {
    method: 'POST', headers: hdrs,
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title: nombre, ...ancho } } }] })
  });
  // Si esto falla por una razón real (permisos, cuota, red) y de todos
  // modos se marca como "ya existe" en el caché, ninguna otra parte de la
  // app vuelve a intentar crearla en el resto de la sesión — quedaría
  // fallando silenciosamente hasta recargar la página. Un 400 porque ya
  // existe una hoja con ese nombre (carrera con otra pestaña/usuario) sí
  // se trata como éxito; cualquier otro error se propaga.
  // Y se olvida el tamaño de las hojas: la nueva no estaba en esa lista.
  if (resp.ok) { _hojasExistentesCache.add(nombre); _cacheFilasPorHoja = null; return; }
  const txt = await resp.text();
  if (resp.status === 400 && /already exists/i.test(txt)) { _hojasExistentesCache.add(nombre); return; }
  throw new Error('No se pudo crear la hoja ' + nombre + ' (HTTP ' + resp.status + ')');
}

// ── Helper: asegurar encabezados en una hoja específica ──
// Envoltura que une las llamadas simultáneas para la MISMA hoja en una
// sola petición (ver el comentario de _asegurarHojaEnVuelo arriba).
async function asegurarHoja(nombre, cols) {
  if (_cacheEncabezadosHoja[nombre]) return _cacheEncabezadosHoja[nombre];
  if (!_asegurarHojaEnVuelo[nombre]) {
    _asegurarHojaEnVuelo[nombre] = _asegurarHojaReal(nombre, cols)
      .finally(() => { delete _asegurarHojaEnVuelo[nombre]; });
  }
  return _asegurarHojaEnVuelo[nombre];
}

/** La fila 1 COMPLETA de una hoja, sin importar cuántas columnas tenga.
 *  Antes se leía solo hasta la columna que alcanzaba la lista del código:
 *  si la hoja tenía columnas de más, las que sobraban no se veían y un
 *  encabezado nuevo se escribía encima de una de ellas. */
async function _leerEncabezadosHoja(nombre) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const r = await fetch(base + '/values/' + encodeURIComponent(nombre + '!1:1'), { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  // Si esta lectura falla por cualquier otro motivo, NO se puede asumir que
  // la hoja está vacía (eso dispara una reescritura de encabezados sobre
  // datos que sí existen) — hay que avisar en vez de seguir silenciosamente.
  if (!r.ok) {
    const txt = await r.text();
    let msg = 'Error ' + r.status;
    try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('No se pudo leer los encabezados de ' + nombre + ': ' + msg);
  }
  const d = await r.json();
  return (d.values && d.values[0]) ? d.values[0].map(c => String(c)) : [];
}

/** Le agrega columnas a una hoja que ya existe hasta llegar a `columnas`.
 *  Devuelve si quedó: el proxy solo se lo permite a un administrador. */
async function _ampliarHoja(nombre, columnas) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  const meta = await fetch(base + '?fields=' + encodeURIComponent('sheets.properties(sheetId,title,gridProperties(columnCount))'), { headers: hdrs });
  const hoja = meta.ok && ((await meta.json()).sheets || []).map(h => h.properties).find(h => h.title === nombre);
  const faltan = hoja ? columnas - (hoja.gridProperties?.columnCount || 0) : 0;
  if (faltan <= 0) return false;
  const r = await fetch(base + ':batchUpdate', { method: 'POST', headers: hdrs,
    body: JSON.stringify({ requests: [{ appendDimension: { sheetId: hoja.sheetId, dimension: 'COLUMNS', length: faltan } }] }) });
  return r.ok;
}

async function _asegurarHojaReal(nombre, cols) {
  const base   = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs   = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  // Primero asegurarse de que la hoja exista
  await crearHojaSiNoExiste(nombre, cols.length);
  const existing = await _leerEncabezadosHoja(nombre);
  const missing  = cols.filter(c => !existing.includes(c));
  if (existing.length === 0 || missing.length > 0) {
    const final = existing.length === 0 ? cols : [...existing, ...missing];
    const cf2   = numToCol(final.length - 1);
    const escribir = () => fetch(base + '/values/' + encodeURIComponent(nombre + '!A1:' + cf2 + '1') + '?valueInputOption=RAW', {
      method: 'PUT', headers: hdrs, body: JSON.stringify({ values: [final] })
    });
    let putResp = await escribir();
    // Las variables nuevas no caben en el ancho de la hoja: se amplía y se
    // vuelve a escribir.
    if (putResp.status === 400 && /exceeds grid limits/i.test(await putResp.clone().text())) {
      if (!(await _ampliarHoja(nombre, final.length))) throw new Error(`La hoja ${nombre} necesita más columnas. Pídele a un administrador que abra este reporte una vez`);
      putResp = await escribir();
    }
    // No cachear "final" como si ya estuviera escrito si la escritura
    // falló — de lo contrario, llamadas futuras en la misma sesión creen
    // que los encabezados ya están correctos y nunca vuelven a intentarlo.
    if (!putResp.ok) throw new Error('No se pudieron escribir los encabezados de ' + nombre + ' (HTTP ' + putResp.status + ')');
    _cacheEncabezadosHoja[nombre] = final;
    return final;
  }
  _cacheEncabezadosHoja[nombre] = existing;
  return existing;
}

/** Una fila leída de la hoja como objeto { columna: valor }. Si la hoja
 *  tiene una columna con el mismo nombre repetida (sobrante de una versión
 *  vieja de la hoja), la copia vacía no borra el valor de la otra: antes
 *  dejaba, por ejemplo, todos los reportes sin compresor y Variables no
 *  encontraba ninguno. Las columnas sin nombre no se leen. Todas las
 *  lecturas de hojas usan esta función, para que no vuelvan a diferir. */
function _filaComoObjeto(cols, fila, obj = {}) {
  cols.forEach((c, j) => {
    if (!c) return;
    const val = fila && fila[j] !== undefined && fila[j] !== null ? fila[j] : '';
    if (obj[c] === undefined || val !== '') obj[c] = val;
  });
  return obj;
}

/** Una fila en el orden REAL de las columnas de la hoja (el que devuelve
 *  asegurarHoja), a partir de { columna: valor }. Anexar por posición
 *  descuadra los datos si alguien movió o agregó una columna en la hoja. */
function _filaSegunEncabezados(cols, valores) {
  return cols.map(c => (Object.prototype.hasOwnProperty.call(valores, c) ? valores[c] : ''));
}

/** Reemplaza todo el contenido de una pestaña: encabezados (cols) y una
 *  fila por objeto. Lo que había debajo se borra. Para listas que se cargan
 *  enteras desde un archivo (equipos de las empresas, datos de placa). */
async function _reescribirHoja(nombre, cols, objetos) {
  const valores = [cols, ...objetos.map(o => cols.map(c => o[c] ?? ''))];
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId + '/values/';
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  const fin = numToCol(cols.length - 1);
  const r = await fetch(base + encodeURIComponent(nombre + '!A1:' + fin + valores.length) + '?valueInputOption=RAW',
    { method: 'PUT', headers: hdrs, body: JSON.stringify({ values: valores }) });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
  if (!r.ok) throw new Error('Google respondió ' + r.status);
  const sobra = await fetch(base + encodeURIComponent(nombre + '!A' + (valores.length + 1) + ':' + fin) + ':clear', { method: 'POST', headers: hdrs, body: '{}' });
  if (!sobra.ok) console.warn('No se pudieron borrar las filas sobrantes de ' + nombre + ' (HTTP ' + sobra.status + ')');
  _invalidarCacheHoja(nombre);
}

// ── Helper: append filas a una hoja ──
async function appendHoja(nombre, rows) {
  if (!rows || rows.length === 0) return;
  const base   = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs   = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  const colFin = numToCol(rows[0].length - 1);
  const url    = base + '/values/' + encodeURIComponent(nombre + '!A:' + colFin) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';
  const resp   = await fetch(url, { method: 'POST', headers: hdrs, body: JSON.stringify({ values: rows }) });
  if (!resp.ok) {
    if (resp.status === 401) {
      mostrarModalSesionExpirada();
      throw new Error('401 Token expirado — cierra sesión y vuelve a entrar');
    }
    const txt = await resp.text();
    let msg = 'Error ' + resp.status;
    try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('Hoja ' + nombre + ': ' + msg);
  }
  _invalidarCacheHoja(nombre);
}
