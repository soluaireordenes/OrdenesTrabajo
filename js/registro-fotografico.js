// Registro fotográfico.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   REGISTRO FOTOGRÁFICO — vía Apps Script de fotos
   (ver FOTOS_CONFIG). Sube y sirve las fotos
   siempre desde la cuenta dueña del proyecto, no
   desde el Drive personal de quien las suba — así
   cualquiera puede subir/ver sin depender de su
   propio login/permisos de Google.
══════════════════════════════════════════════ */

/**
 * Sube una foto para una orden específica, opcionalmente asociada a una tarea.
 * @param {File} file - archivo de imagen (de <input type="file">)
 * @param {string} numeroOrden
 * @param {string} tareaDescripcion - texto de la tarea relacionada (opcional)
 * @returns {Object} fila de foto guardada { driveFileId, urlVer, urlDescarga, tareaDescripcion, subidoPor, fecha }
 */
async function subirFotoOrden(file, numeroOrden, tareaDescripcion) {
  if (!file.type.startsWith('image/')) throw new Error('El archivo seleccionado no es una imagen');

  // 1. Achicarla y pasarla a base64 (se manda al Apps Script, no a Drive
  //    directo). Ver _prepararFotoParaSubir: si no se puede achicar, va tal cual.
  const foto = await _prepararFotoParaSubir(file, `${numeroOrden}_${Date.now()}`);

  const subidoPor = currentUser?.name || currentUser?.email || '';
  const fecha     = new Date().toISOString();

  // 2. Subirla al Apps Script de fotos: la guarda SIEMPRE en la misma cuenta
  //    dueña del proyecto, sin importar quién la suba.
  const resp = await _postScriptFotos({
    accion: 'subirFoto',
    tipo: 'orden',
    codigo: numeroOrden,
    nombreArchivo: foto.nombreArchivo,
    mimeType: foto.mimeType,
    base64: foto.base64,
    tareaDescripcion: tareaDescripcion || '',
    subidoPor,
    correo: currentUser?.email || ''
  });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.mensaje || 'Error al subir la foto');

  // 3. Registrar fila en hoja Fotos (igual que antes)
  await asegurarHoja(SH.fotos, FOTOS_COLS);
  await appendHoja(SH.fotos, [[
    numeroOrden, '', data.driveFileId, data.urlVer, data.urlVer, tareaDescripcion || '', subidoPor, fecha
  ]]);

  return { driveFileId: data.driveFileId, urlVer: data.urlVer, urlDescarga: data.urlVer, tareaDescripcion: tareaDescripcion||'', subidoPor, fecha };
}

/** La foto que se sube desde el editor de la orden abierta (modalOrdenId). */
function subirFotoOrdenEnEdicion(inputEl) {
  return manejarSubidaFoto(inputEl, modalOrdenId, '', 'e_galeria-fotos-orden');
}

/**
 * Maneja el input de archivo del checklist de tareas: sube la foto,
 * actualiza el array local de fotos de la orden y refresca la vista.
 */
async function manejarSubidaFoto(inputEl, ordenId, tareaDescripcion, contId) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  const o = allOrdenes.find(x => String(x.id) === String(ordenId) || x.NumeroOrden === ordenId);
  if (!o) return;

  const zonaId = 'fotos-zona-' + (tareaDescripcion ? tareaDescripcion.replace(/[^a-zA-Z0-9]/g,'') : 'general');
  const zona = document.getElementById(zonaId);
  if (zona) zona.insertAdjacentHTML('beforeend', `<span class="foto-subiendo" style="font-size:11px;color:var(--text3)">Subiendo...</span>`);

  try {
    const fotoGuardada = await subirFotoOrden(file, o.NumeroOrden, tareaDescripcion || '');
    if (!Array.isArray(o.fotos)) o.fotos = [];
    o.fotos.push(fotoGuardada);
    guardarLocal();
    renderFotosOrden(o, contId, false); // refresca la sección completa de fotos
  } catch (e) {
    alert('❌ No se pudo subir la foto: ' + e.message);
    if (zona) { const s = zona.querySelector('.foto-subiendo'); if (s) s.remove(); }
  } finally {
    inputEl.value = ''; // permite volver a elegir el mismo archivo si hace falta
  }
}

/** Helper para el botón de cámara de cada fila de tarea en el editor "Completar":
 *  toma la descripción actual de la fila y sube la foto asociándola a esa tarea. */
function manejarSubidaFotoTarea(inputEl) {
  const tr = inputEl.closest('tr');
  const descInput = tr ? tr.querySelector('input[type="text"]') : null;
  const tareaDescripcion = descInput ? descInput.value : '';
  manejarSubidaFoto(inputEl, modalOrdenId, tareaDescripcion, 'e_galeria-fotos-orden');
}

/** Elimina una foto (de la vista y, opcionalmente, de Drive) */
async function eliminarFotoOrden(ordenId, driveFileId, contId) {
  if (!(await confirmarAccion({ titulo: '¿Eliminar esta foto?', texto: 'Se quita del registro.', aceptar: 'Eliminar foto', peligro: true }))) return;
  const o = allOrdenes.find(x => String(x.id) === String(ordenId) || x.NumeroOrden === ordenId);
  if (!o || !Array.isArray(o.fotos)) return;

  // Primero el registro en la hoja Fotos: si solo se borraba de la memoria
  // del celular y de Drive, al recargar la orden la fila seguía ahí y la
  // foto volvía como un recuadro roto.
  try {
    await _eliminarFilasPorValorColumna(SH.fotos, 'DriveFileId', driveFileId);
  } catch (e) {
    alert('No se pudo quitar la foto del registro: ' + e.message + '\n\nIntenta de nuevo con conexión.');
    return;
  }
  o.fotos = o.fotos.filter(f => f.driveFileId !== driveFileId);
  guardarLocal();
  renderFotosOrden(o, contId, false);
  _borrarArchivoFotoDrive(driveFileId);
}

/** Manda a la papelera de Drive el archivo de una foto (best-effort: si
 *  falla, solo queda el archivo huérfano en Drive; el registro ya se quitó). */
async function _borrarArchivoFotoDrive(driveFileId) {
  try {
    await _postScriptFotos({ accion: 'eliminarFoto', driveFileId, correo: currentUser?.email || '' });
  } catch(e) { console.warn('No se pudo borrar la foto de Drive:', e.message); }
}

/** Caché en memoria: una vez traída una foto, no se vuelve a pedir. */
const _fotoDataUrlCache = {};
// Por qué no cargó cada foto: lo que respondieron el proxy y el script de
// fotos. Se muestra donde iría la foto, en vez de un "No se pudo cargar" sin
// pista (en el celular no hay consola donde mirarlo).
const _fotoMotivoFallo = {};
let _fotosUltimoErrorProxy = '';
function _motivoFotoFallida(driveFileId) { return _fotoMotivoFallo[driveFileId] || ''; }
function _htmlMotivoFotoFallida(driveFileId) {
  const m = _motivoFotoFallida(driveFileId);
  return m ? `<br><span style="font-size:10px;color:var(--text3)">${esc(m)}</span>` : '';
}

/** Le pide la foto al Apps Script (que la entrega como JSON con el
 *  contenido en base64, porque un Web App de Apps Script no puede
 *  devolver una imagen binaria directa desde doGet) y arma un
 *  data:URL listo para usar como src de una imagen. */
/** fetch con tope de tiempo: si el Apps Script no responde dentro de `ms`,
 *  se aborta y se trata como error, para que la carga de fotos (y con ella la
 *  generación de un informe) NUNCA se quede colgada esperando al servidor.
 *  OJO: el tope es solo una red de seguridad contra cuelgues. Una foto
 *  completa servida por el Apps Script puede tardar bastante (con varias
 *  pidiéndose a la vez); con 12 s se cortaban TODAS y el informe salía sin
 *  fotos. Por eso es amplio (90 s). */
async function _fetchFotoConTimeout(url, ms, init) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, Object.assign({}, init || {}, { signal: ctrl.signal }));
  } finally {
    clearTimeout(t);
  }
}

/** Hasta cuándo NO se intenta el proxy de fotos. Antes, si la primera foto
 *  de la sesión fallaba por el proxy (un microcorte, por ejemplo), quedaba
 *  apagado hasta recargar y todas las fotos iban al Apps Script, que es
 *  justo el que se queda atascado en Workspace. Ahora un fallo solo lo pausa
 *  un minuto; después se vuelve a probar. */
let _fotosProxyPausaHasta = 0;
const FOTOS_PROXY_PAUSA_MS = 60000;

/** Trae un archivo de Drive por el proxy (Cloudflare Worker → Google Drive
 *  con la cuenta de servicio). No pasa por el Apps Script, cuya respuesta se
 *  queda a veces atascada en script.googleusercontent.com. */
async function _archivoDesdeProxy(driveFileId) {
  const resp = await _fetchFotoConTimeout(
    PROXY_URL + '/foto?id=' + encodeURIComponent(driveFileId), 30000,
    { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (!resp.ok) {
    // El proxy explica el motivo en su respuesta (p. ej. "Drive respondió
    // 404": la cuenta de servicio no tiene acceso a esa carpeta).
    let mensaje = '';
    try { mensaje = (await resp.json()).mensaje || ''; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('respondió ' + resp.status + (mensaje ? ' (' + mensaje + ')' : ''));
  }
  return resp.blob();
}

/** ¿Vale la pena intentar el proxy ahora? */
function _fotosProxyDisponible() {
  return !!googleAccessToken && Date.now() >= _fotosProxyPausaHasta;
}
/** Cualquier fallo pausa el proxy, también un 404: Drive responde 404 cuando
 *  la cuenta de servicio no tiene acceso a la carpeta, así que no sirve para
 *  distinguir "esa foto no existe" de "el proxy no está listo". */
function _fotosProxyFallo() {
  _fotosProxyPausaHasta = Date.now() + FOTOS_PROXY_PAUSA_MS;
}

/** Una foto por el proxy, como data:URL. */
async function _fotoDesdeProxy(driveFileId) {
  const blob = await _archivoDesdeProxy(driveFileId);
  if (!/^image\//i.test(blob.type)) throw new Error('El proxy no devolvió una imagen');
  return await new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result);
    lector.onerror = () => reject(lector.error || new Error('No se pudo leer la imagen'));
    lector.readAsDataURL(blob);
  });
}

async function _obtenerDataUrlFoto(driveFileId) {
  if (!driveFileId) return '';
  const cacheKey = driveFileId;
  if (_fotoDataUrlCache[cacheKey]) return _fotoDataUrlCache[cacheKey];
  // 1) Primero por el proxy (más rápido y confiable). Si falla, se pausa un
  //    minuto y mientras tanto se va directo al Apps Script.
  if (_fotosProxyDisponible()) {
    try {
      const dataUrl = await _fotoDesdeProxy(driveFileId);
      _fotoDataUrlCache[cacheKey] = dataUrl;
      return dataUrl;
    } catch (e) {
      _fotosProxyFallo();
      _fotosUltimoErrorProxy = e.message;
      console.warn('Foto por proxy falló, se intenta con el Apps Script:', driveFileId, e.message);
    }
  }
  // 2) Respaldo: el Apps Script de fotos de la sede.
  // Se reintenta un par de veces: cuando hay muchas fotos en pantalla, el
  // Apps Script a veces rechaza una petición por saturación momentánea, y sin
  // reintento esa foto quedaba marcada "No se pudo cargar" para siempre.
  let ultimoError = '';
  for (let intento = 0; intento < 3; intento++) {
    try {
      const resp = await _fetchFotoConTimeout(await _urlScriptFotos({ id: driveFileId }, intento > 0 && _paseFotosCache === null), 90000);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      if (data.paseInvalido) _paseFotosCache = null; // el siguiente intento pide un pase nuevo
      if (!data.ok) throw new Error(data.mensaje || 'Respuesta inválida del servidor');
      const dataUrl = `data:${data.mimeType};base64,${data.base64}`;
      _fotoDataUrlCache[cacheKey] = dataUrl;
      return dataUrl;
    } catch (e) {
      ultimoError = e.message;
      if (e.name === 'AbortError') break; // se agotó el tiempo: no reintentar
      if (intento < 2) await new Promise(r => setTimeout(r, 500 * (intento + 1)));
    }
  }
  console.warn('No se pudo cargar la foto', driveFileId, ultimoError);
  _fotoMotivoFallo[driveFileId] = [ultimoError ? 'Script de fotos: ' + ultimoError : '',
    _fotosUltimoErrorProxy ? 'Proxy: ' + _fotosUltimoErrorProxy : ''].filter(Boolean).join(' · ');
  return '';
}

/** Precarga fotos en caché pidiéndolas UNA POR UNA pero en paralelo (de a
 *  `tamLote` a la vez). Cada petición trae una sola foto, así el Apps Script
 *  responde rápido y liviano — a diferencia de pedir muchas en un mismo
 *  request, que lo hacía tardar o cortarse por tope de tiempo. Los errores no importan:
 *  _obtenerDataUrlFoto ya devuelve '' y el documento se arma igual sin esa foto.
 *  `alAvanzar(hechas, total)` reporta el progreso. */
async function _precargarFotosEnLotes(ids, alAvanzar, tamLote = 10) {
  const total = ids.length;
  if (!total) return;
  let hechas = 0;
  for (let i = 0; i < total; i += tamLote) {
    // El avance se reporta foto por foto (no por tanda), para que se vea
    // que el informe sigue trabajando aunque el servidor vaya lento.
    await Promise.all(ids.slice(i, i + tamLote).map(async id => {
      await _obtenerDataUrlFoto(id);
      hechas++;
      if (alAvanzar) alAvanzar(hechas, total);
    }));
  }
}

/** Pinta la foto en el <img> indicado (y, si se pasa, ajusta el href del
 *  <a> que la envuelve para que al hacer clic abra la imagen completa). */
async function _cargarFotoEnImg(driveFileId, imgEl, aEl) {
  if (!driveFileId || !imgEl) return;
  const dataUrl = await _obtenerDataUrlFoto(driveFileId);
  if (dataUrl) {
    imgEl.src = dataUrl;
    if (aEl) aEl.href = dataUrl;
  } else {
    const motivo = _motivoFotoFallida(driveFileId);
    imgEl.alt = 'No se pudo cargar' + (motivo ? ' — ' + motivo : '');
    imgEl.title = motivo;
    // Al tocarla se abre el archivo en Drive: quien tenga acceso la ve ahí, y
    // en "Detalles" se sabe en qué carpeta y de qué cuenta quedó (para
    // compartirla con la cuenta de servicio del proxy).
    if (aEl) {
      aEl.href = 'https://drive.google.com/file/d/' + encodeURIComponent(driveFileId) + '/view';
      aEl.title = 'Abrir en Drive' + (motivo ? ' — ' + motivo : '');
    }
  }
}

/** Renderiza (o re-renderiza) la galería de fotos. contId permite usarla en distintos
 *  paneles (Ver = solo lectura, Completar = con botón de eliminar). */
function renderFotosOrden(orden, contId, readonly) {
  contId = contId || 'galeria-fotos-orden';
  const cont = document.getElementById(contId);
  if (!cont) return;
  const fotos = Array.isArray(orden.fotos) ? orden.fotos : [];

  if (!fotos.length) {
    cont.innerHTML = '<div style="font-size:12px;color:var(--text3);font-style:italic;padding:6px 0">Sin fotos registradas aún.</div>';
    return;
  }

  // En modo lectura (PDF/detalle) las fotos se ven completas y grandes, sin
  // recortar nada — en modo edición se usan miniaturas más compactas en grilla.
  const minColW = readonly ? 280 : 220;
  const imgH    = readonly ? 320 : 180;
  const fit     = readonly ? 'contain' : 'cover';
  const bg      = readonly ? 'var(--surface)' : 'var(--surface2)';

  // data-galeria: al tocar una foto se abre en el visor (js/fotos.js) y se
  // pasa a las demás de la orden con las flechas.
  let htmlTexto = `<div data-galeria style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${minColW}px,1fr));gap:14px;margin-top:8px">`;
  fotos.forEach((f, i) => {
    const imgId = `foto-img-${contId}-${i}`;
    const aId   = `foto-a-${contId}-${i}`;
    htmlTexto += `
      <div style="position:relative;border:1px solid var(--border);border-radius:6px;overflow:hidden;page-break-inside:avoid">
        <a id="${aId}" href="#" target="_blank" rel="noopener" data-visor-foto="${esc(f.driveFileId)}" data-titulo="${esc(f.tareaDescripcion || 'Foto ' + (i + 1))}" data-onclick="return _verFotoEnVisor(this)" aria-label="Ver la foto en grande">
          <img id="${imgId}" alt="Foto evidencia" style="width:100%;height:${imgH}px;object-fit:${fit};display:block;background:${bg}">
        </a>
        ${readonly ? '' : `<button data-onclick="eliminarFotoOrden(${_jsArg(orden.id||orden.NumeroOrden)},${_jsArg(f.driveFileId)},${_jsArg(contId)})"
          title="Eliminar foto"
          style="position:absolute;top:3px;right:3px;background:rgba(180,30,30,.85);color:white;border:none;border-radius:50%;width:20px;height:20px;font-size:11px;cursor:pointer;line-height:1">✕</button>`}
        ${f.tareaDescripcion ? `<div style="font-size:10px;color:var(--text3);padding:3px 5px;background:var(--surface2);border-top:1px solid var(--border);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(f.tareaDescripcion)}</div>` : ''}
      </div>`;
  });
  htmlTexto += '</div>';
  cont.innerHTML = htmlTexto;

  // Cargar cada imagen — ya no necesita token, se sirve vía el Apps Script de fotos
  fotos.forEach((f, i) => {
    const imgEl = document.getElementById(`foto-img-${contId}-${i}`);
    const aEl   = document.getElementById(`foto-a-${contId}-${i}`);
    _cargarFotoEnImg(f.driveFileId, imgEl, aEl);
  });
}

/** ¿Esta hoja ya tiene filas de esa orden? Se usa solo al REINTENTAR una
 *  orden que quedó en cola: si el intento anterior alcanzó a escribir la
 *  fila de la orden (o sus tareas) antes de perder la señal, volver a
 *  anexarlas la dejaría duplicada. Cada anexo es atómico —entra completo o
 *  no entra—, así que basta con saber si ya hay alguna fila de esa orden. */
async function _filasDeOrdenYaGuardadas(hoja, cols, numeroOrden) {
  const idx = cols.indexOf('NumeroOrden');
  if (idx < 0 || !numeroOrden) return false;
  const letra = numToCol(idx);
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const r = await fetch(base + '/values/' + encodeURIComponent(hoja + '!' + letra + ':' + letra), { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!r.ok) throw new Error('No se pudo revisar ' + hoja + ' antes de reintentar (HTTP ' + r.status + ')');
  const d = await r.json();
  return (d.values || []).slice(1).some(f => String((f && f[0]) || '') === String(numeroOrden));
}

async function guardarOrdenEnSheets(datos, opciones = {}) {
  const num = datos.NumeroOrden || '';
  // En un reintento, cada hoja que ya recibió sus filas se salta.
  const anexar = async (hoja, cols, filas) => {
    if (!filas.length) return;
    if (opciones.reintento && await _filasDeOrdenYaGuardadas(hoja, cols, num)) return;
    await appendHoja(hoja, filas);
  };

  // ── 1. Hoja Ordenes (datos principales, sin arrays) ──
  const hOrdenes = await asegurarHoja(SH.ordenes, SHEETS_COLS);
  window._sheetsHeaders = hOrdenes;
  const filaOrden = hOrdenes.map(col => {
    const val = datos[col];
    if (val === null || val === undefined) return '';
    if (typeof val === 'object') return '';   // arrays van en hojas propias
    return String(val);
  });
  await anexar(SH.ordenes, hOrdenes, [filaOrden]);

  // ── 2. Hoja Tareas ──
  // Usa el orden REAL de columnas de la hoja (no la constante local): si la
  // hoja creció con columnas agregadas en una versión posterior (como pasó
  // con ObservacionCierre), asegurarHoja las agrega al final, y ese orden
  // puede no coincidir con el de la constante — armar la fila por posición
  // fija desalinearía los datos silenciosamente.
  if (datos.tareas && datos.tareas.length) {
    const colsTareas = await asegurarHoja(SH.tareas, TAREAS_COLS);
    const filasTareas = datos.tareas
      .filter(t => t.descripcion || t.Descripcion)
      .map((t, i) => colsTareas.map(c => {
        if (c === 'NumeroOrden') return num;
        if (c === '#') return i + 1;
        if (c === 'Descripcion') return t.descripcion || t.Descripcion || '';
        if (c === 'TiempoReal') return t.tiempoReal || '';
        if (c === 'OK') return t.ok ? 'SI' : 'NO';
        if (c === 'Responsable') return t.responsable || '';
        if (c === 'ObservacionCierre') return t.observacionFantasma || '';
        return '';
      }));
    await anexar(SH.tareas, colsTareas, filasTareas);
  }

  // ── 3. Hoja Repuestos ──
  if (datos.repuestos && datos.repuestos.length) {
    const colsRep = await asegurarHoja(SH.repuestos, REPUESTOS_COLS);
    const filasRep = datos.repuestos
      .filter(r => r.nombre || r.Nombre)
      .map((r, i) => {
        const cant = Number(r.cantidad || 0);
        const costo = Number(r.costoUnitario || r.costoUnit || 0);
        return colsRep.map(c => {
          if (c === 'NumeroOrden') return num;
          if (c === '#') return i + 1;
          if (c === 'Codigo') return r.codigo || '';
          if (c === 'Nombre') return r.nombre || '';
          if (c === 'Cantidad') return cant;
          if (c === 'Unidades') return r.unidades || 'und';
          if (c === 'CostoUnitario') return costo;
          if (c === 'Subtotal') return cant * costo;
          return '';
        });
      });
    await anexar(SH.repuestos, colsRep, filasRep);
  }

  // ── 4. Hoja Insumos ──
  if (datos.insumos && datos.insumos.length) {
    const colsIns = await asegurarHoja(SH.insumos, INSUMOS_COLS);
    const filasIns = datos.insumos
      .filter(i => i.nombre || i.Nombre)
      .map((ins, i) => {
        const cant = Number(ins.cantidad || 0);
        const costo = Number(ins.costoUnitario || ins.costoUnit || 0);
        return colsIns.map(c => {
          if (c === 'NumeroOrden') return num;
          if (c === '#') return i + 1;
          if (c === 'Codigo') return ins.codigo || '';
          if (c === 'Nombre') return ins.nombre || '';
          if (c === 'Cantidad') return cant;
          if (c === 'Unidades') return ins.unidades || 'und';
          if (c === 'CostoUnitario') return costo;
          if (c === 'Subtotal') return cant * costo;
          return '';
        });
      });
    await anexar(SH.insumos, colsIns, filasIns);
  }

  // ── 5. Hoja Servicios ──
  if (datos.servicios && datos.servicios.length) {
    const colsServ = await asegurarHoja(SH.servicios, SERVICIOS_COLS);
    const filasServ = datos.servicios
      .filter(s => s.nombre || s.Nombre)
      .map((s, i) => {
        const cant = Number(s.cantidad || 0);
        const costo = Number(s.costoUnitario || s.costoUnit || 0);
        return colsServ.map(c => {
          if (c === 'NumeroOrden') return num;
          if (c === '#') return i + 1;
          if (c === 'Codigo') return s.codigo || '';
          if (c === 'Nombre') return s.nombre || '';
          if (c === 'Cantidad') return cant;
          if (c === 'Unidades') return s.unidades || 'und';
          if (c === 'CostoUnitario') return costo;
          if (c === 'Subtotal') return cant * costo;
          return '';
        });
      });
    await anexar(SH.servicios, colsServ, filasServ);
  }
}

/** Como guardarOrdenEnSheets, pero para varias órdenes a la vez: arma en
 *  memoria las filas de Ordenes/Tareas/Repuestos/Insumos de TODAS las
 *  órdenes recibidas y hace un solo append por hoja, en vez de repetir la
 *  ida-y-vuelta a Sheets orden por orden. La usan las verificaciones
 *  automáticas (informes periódicos, planes de mantenimiento) cuando
 *  varios equipos cruzan su intervalo al mismo tiempo — generar y guardar
 *  cada orden por separado en esos casos multiplica las peticiones a
 *  Sheets y agota la cuota por minuto. */
async function guardarOrdenesEnSheetsEnLote(ordenes) {
  if (!ordenes || !ordenes.length) return;

  const colsOrdenes = await asegurarHoja(SH.ordenes, SHEETS_COLS);
  const filasOrdenes = ordenes.map(datos => colsOrdenes.map(col => {
    const val = datos[col];
    if (val === null || val === undefined) return '';
    if (typeof val === 'object') return '';
    return String(val);
  }));
  await appendHoja(SH.ordenes, filasOrdenes);

  const hayTareas    = ordenes.some(o => o.tareas    && o.tareas.length);
  const hayRepuestos = ordenes.some(o => o.repuestos && o.repuestos.length);
  const hayInsumos   = ordenes.some(o => o.insumos   && o.insumos.length);

  if (hayTareas) {
    const colsTareas = await asegurarHoja(SH.tareas, TAREAS_COLS);
    const filasTareas = [];
    for (const datos of ordenes) {
      const num = datos.NumeroOrden || '';
      if (!datos.tareas || !datos.tareas.length) continue;
      datos.tareas.filter(t => t.descripcion || t.Descripcion).forEach((t, i) => {
        filasTareas.push(colsTareas.map(c => {
          if (c === 'NumeroOrden') return num;
          if (c === '#') return i + 1;
          if (c === 'Descripcion') return t.descripcion || t.Descripcion || '';
            if (c === 'TiempoReal') return t.tiempoReal || '';
          if (c === 'OK') return t.ok ? 'SI' : 'NO';
          if (c === 'Responsable') return t.responsable || '';
          if (c === 'ObservacionCierre') return t.observacionFantasma || '';
          return '';
        }));
      });
    }
    if (filasTareas.length) await appendHoja(SH.tareas, filasTareas);
  }

  if (hayRepuestos) {
    const colsRep = await asegurarHoja(SH.repuestos, REPUESTOS_COLS);
    const filasRep = [];
    for (const datos of ordenes) {
      const num = datos.NumeroOrden || '';
      if (!datos.repuestos || !datos.repuestos.length) continue;
      datos.repuestos.filter(r => r.nombre || r.Nombre).forEach((r, i) => {
        const cant = Number(r.cantidad || 0);
        const costo = Number(r.costoUnitario || r.costoUnit || 0);
        filasRep.push(colsRep.map(c => {
          if (c === 'NumeroOrden') return num;
          if (c === '#') return i + 1;
          if (c === 'Codigo') return r.codigo || '';
          if (c === 'Nombre') return r.nombre || '';
          if (c === 'Cantidad') return cant;
          if (c === 'Unidades') return r.unidades || 'und';
          if (c === 'CostoUnitario') return costo;
          if (c === 'Subtotal') return cant * costo;
          return '';
        }));
      });
    }
    if (filasRep.length) await appendHoja(SH.repuestos, filasRep);
  }

  if (hayInsumos) {
    const colsIns = await asegurarHoja(SH.insumos, INSUMOS_COLS);
    const filasIns = [];
    for (const datos of ordenes) {
      const num = datos.NumeroOrden || '';
      if (!datos.insumos || !datos.insumos.length) continue;
      datos.insumos.filter(i => i.nombre || i.Nombre).forEach((ins, i) => {
        const cant = Number(ins.cantidad || 0);
        const costo = Number(ins.costoUnitario || ins.costoUnit || 0);
        filasIns.push(colsIns.map(c => {
          if (c === 'NumeroOrden') return num;
          if (c === '#') return i + 1;
          if (c === 'Codigo') return ins.codigo || '';
          if (c === 'Nombre') return ins.nombre || '';
          if (c === 'Cantidad') return cant;
          if (c === 'Unidades') return ins.unidades || 'und';
          if (c === 'CostoUnitario') return costo;
          if (c === 'Subtotal') return cant * costo;
          return '';
        }));
      });
    }
    if (filasIns.length) await appendHoja(SH.insumos, filasIns);
  }
}

// Convierte índice numérico (0-based) a letra de columna (A, B, ..., Z, AA, AB...)
function numToCol(n) {
  let s = '';
  while (n >= 0) { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; }
  return s;
}

/** Lee VARIAS hojas en UNA sola peticion, con values:batchGet.
 *
 *  Google Sheets limita las lecturas a 60 por minuto POR USUARIO, y si
 *  todos los tecnicos entran con la misma cuenta esas 60 se reparten entre
 *  todos. Cargar las ordenes costaba 6 lecturas —Ordenes, Tareas,
 *  Repuestos, Insumos, Servicios y Fotos— cada vez que alguien abria el
 *  sistema; con batchGet cuesta 1.
 *
 *  Devuelve { hoja: filas[][] } con las filas crudas, encabezado incluido.
 *  Si alguna hoja todavia no existe, batchGet rechaza la peticion entera,
 *  asi que en ese caso se crean las que falten y se reintenta una vez.
 */
async function _leerVariasHojasEnUnaPeticion(nombres, colsPorHoja) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken };
  const url = base + '/values:batchGet?'
    + nombres.map(n => 'ranges=' + encodeURIComponent(n + '!A:ZZ')).join('&');

  async function pedir() {
    const r = await fetch(url, { headers: hdrs });
    if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
    if (!r.ok) {
      const t = await r.text();
      let msg = 'Error ' + r.status;
      try { msg = JSON.parse(t).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
      const err = new Error(msg); err.httpStatus = r.status; throw err;
    }
    const d = await r.json();
    const out = {};
    // batchGet devuelve los rangos en el mismo orden en que se pidieron.
    (d.valueRanges || []).forEach((vr, i) => { out[nombres[i]] = vr.values || []; });
    nombres.forEach(n => { if (!out[n]) out[n] = []; });
    return out;
  }

  try {
    return await pedir();
  } catch (e) {
    if (!/parse range|Unable to parse|not found/i.test(e.message) || !colsPorHoja) throw e;
    // Alguna hoja no existe todavia (sede nueva): se crean y se reintenta.
    for (const n of nombres) {
      if (colsPorHoja[n]) { try { await asegurarHoja(n, colsPorHoja[n]); } catch (_) { /* si no se pudo crear, el reintento de abajo da el error real */ } }
    }
    return await pedir();
  }
}

async function cargarOrdenesDeSheets() {
  // El chequeo de encabezados de Ordenes (que puede repararlos si faltan) y
  // la lectura de las hojas no dependen uno del otro en el caso normal, así
  // que se piden en paralelo: esperar uno y luego el otro era buena parte de
  // la demora al reiniciar el sistema. Si alguna pestaña todavía no existe
  // (Servicios en una sede que nunca la ha usado, por ejemplo), la lectura
  // en lote la crea y vuelve a intentar.
  // Las SEIS hojas se leen en UNA sola peticion. Antes eran 6 lecturas
  // sueltas por cada carga del sistema, y con el limite de 60 lecturas por
  // minuto y por usuario —compartido si varios tecnicos entran con la
  // misma cuenta— eso agotaba la cuota y el sistema empezaba a fallar con
  // "Quota exceeded" al abrir cualquier reporte.
  const HOJAS_ORDEN = [SH.ordenes, SH.tareas, SH.repuestos, SH.insumos, SH.servicios, SH.fotos];
  const COLS_ORDEN = {
    [SH.ordenes]: SHEETS_COLS, [SH.tareas]: TAREAS_COLS, [SH.repuestos]: REPUESTOS_COLS,
    [SH.insumos]: INSUMOS_COLS, [SH.servicios]: SERVICIOS_COLS, [SH.fotos]: FOTOS_COLS,
  };
  const [hOrdenesHeaders, crudo] = await Promise.all([
    asegurarHoja(SH.ordenes, SHEETS_COLS),
    _leerVariasHojasEnUnaPeticion(HOJAS_ORDEN, COLS_ORDEN),
  ]);
  window._sheetsHeaders = hOrdenesHeaders;

  // Filas de la hoja → objetos con las columnas por nombre.
  const aObjetos = (filas) => {
    if (!filas || filas.length < 2) return [];
    const cols = filas[0];
    return filas.slice(1).map(row => _filaComoObjeto(cols, row));
  };

  const filasOrden = crudo[SH.ordenes] || [];
  if (filasOrden.length < 2) return [];
  const ordenCols = filasOrden[0];
  const ordenes = filasOrden.slice(1).map((row, i) => {
    const obj = _filaComoObjeto(ordenCols, row, { _row: i + 2 });
    obj.id = obj.NumeroOrden || ('local-' + i);
    if (obj.Prioridad === 'Normal') obj.Prioridad = 'Media'; // compatibilidad con órdenes guardadas antes del cambio de nombre
    obj.tareas    = [];
    obj.repuestos = [];
    obj.insumos   = [];
    obj.servicios = [];
    obj.fotos     = [];
    ['FirmaCreador','FirmaCierre'].forEach(c => { if (typeof obj[c] !== 'string') obj[c] = ''; });
    // Qué firmas trae Sheets, anotado AHORA — antes de que el merge de
    // cargarOrdenes() complete las que falten con lo que hubiera en el
    // navegador. Después ya no se distingue "Sheets la tiene" de "la
    // teníamos aquí", y esa diferencia es la que decide si la copia local
    // puede soltarla sin perderla (ver _ordenesParaGuardarLocal).
    obj._firmasEnSheets = ['FirmaCreador','FirmaCierre'].filter(c => obj[c]);
    return obj;
  });

  // Ya vinieron en la misma peticion de arriba: solo hay que darles forma.
  const tareasRows    = aObjetos(crudo[SH.tareas]);
  const repuestosRows = aObjetos(crudo[SH.repuestos]);
  const insumosRows   = aObjetos(crudo[SH.insumos]);
  const serviciosRows = aObjetos(crudo[SH.servicios]);
  const fotosRows     = aObjetos(crudo[SH.fotos]);

  // Indexar por NumeroOrden
  const idx = {};
  ordenes.forEach(o => { idx[o.NumeroOrden] = o; });

  tareasRows.forEach(r => {
    if (r.NumeroOrden && idx[r.NumeroOrden]) {
      idx[r.NumeroOrden].tareas.push({
        descripcion:    r.Descripcion || '',
        tiempoReal:     r.TiempoReal || '',
        ok:             r.OK === 'SI',
        responsable:    r.Responsable || '',
        observacionFantasma: r.ObservacionCierre || ''
      });
    }
  });

  // Repuestos e insumos: se toman tal cual vienen de la hoja — cada fila es
  // una entrada independiente, incluso si el mismo producto aparece 2 veces
  // en la misma orden (pasa a propósito cuando se usan 2 lotes distintos
  // de inventario, cada uno con su propio precio).
  repuestosRows.forEach(r => {
    if (r.NumeroOrden && idx[r.NumeroOrden]) {
      idx[r.NumeroOrden].repuestos.push({
        codigo: r.Codigo||'', nombre: r.Nombre||'',
        cantidad: r.Cantidad||'', unidades: r.Unidades||'und',
        costoUnitario: r.CostoUnitario||'0',
      });
    }
  });

  insumosRows.forEach(r => {
    if (r.NumeroOrden && idx[r.NumeroOrden]) {
      idx[r.NumeroOrden].insumos.push({
        codigo: r.Codigo||'', nombre: r.Nombre||'',
        cantidad: r.Cantidad||'', unidades: r.Unidades||'und',
        costoUnitario: r.CostoUnitario||'0',
      });
    }
  });

  serviciosRows.forEach(r => {
    if (r.NumeroOrden && idx[r.NumeroOrden]) {
      idx[r.NumeroOrden].servicios.push({
        codigo: r.Codigo||'', nombre: r.Nombre||'',
        cantidad: r.Cantidad||'', unidades: r.Unidades||'und',
        costoUnitario: r.CostoUnitario||'0',
      });
    }
  });

  fotosRows.forEach(r => {
    if (r.NumeroOrden && idx[r.NumeroOrden]) {
      idx[r.NumeroOrden].fotos.push({
        driveFileId:      r.DriveFileId || '',
        urlVer:           r.UrlVer || '',
        urlDescarga:      r.UrlDescarga || '',
        tareaDescripcion: r.TareaDescripcion || '',
        subidoPor:        r.SubidoPor || '',
        fecha:            r.Fecha || ''
      });
    }
  });

  return ordenes;
}

/* Guardar una orden editada (auditoría M-03: antes una sola función con
   complejidad 53). actualizarOrdenEnSheets coordina: primero la fila de la
   orden y después sus tareas, repuestos, insumos y servicios. */

/** Escribe la fila de la orden en la hoja Órdenes con su sello de guardado.
 *  Lanza un error con .conflicto si alguien la guardó mientras se editaba.
 *  Devuelve { sello, versionAntes }. */
async function _escribirFilaOrden(numeroOrden, campos, versionEsperada) {
  let sello = '', versionAntes = null;
  // Con las columnas al día (ActualizadoEn y ActualizadoPor se agregan
  // solas al final si la hoja no las tenía; queda en caché por sesión).
  let headers = window._sheetsHeaders || SHEETS_COLS;
  try { headers = await asegurarHoja(SH.ordenes, SHEETS_COLS); window._sheetsHeaders = headers; } catch (_) { /* se sigue con las que se conocen */ }
  const colFin  = numToCol(headers.length - 1);
  const base    = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs    = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };

  // ── 1. Actualizar fila en hoja principal (todos los campos, arrays como JSON) ──
  // Antes, si CUALQUIERA de las dos lecturas de abajo fallaba a medias
  // (401 justo cuando el token expira, 429 por cuota, un corte de red),
  // el código seguía de largo tratando la fila como si estuviera vacía y
  // terminaba escribiendo una fila casi en blanco (incluyendo la propia
  // columna A con el NumeroOrden) encima de la fila real en Sheets — es
  // decir, una edición fallida podía borrar el pedido para todos los
  // demás dispositivos aunque en este mismo equipo siguiera viéndose
  // bien (por venir de localStorage). Ahora cualquier fallo de lectura
  // aborta antes de escribir nada.
  const colAResp = await fetch(base + '/values/' + encodeURIComponent(SH.ordenes + '!A:A'), { headers: hdrs });
  if (!colAResp.ok) throw new Error('No se pudo leer la hoja de Órdenes (HTTP ' + colAResp.status + ')');
  const colAData = await colAResp.json();
  // Si la orden no está en la hoja (por ejemplo, la borraron desde otro
  // equipo), antes se seguía de largo sin avisar y solo se escribían sus
  // tareas y repuestos, huérfanos.
  const rowIdxOrden = (colAData.values || []).findIndex((r, i) => i > 0 && r[0] === numeroOrden);
  if (rowIdxOrden < 0) throw new Error('La orden ' + numeroOrden + ' no está en la hoja de Órdenes (¿la eliminaron desde otro equipo?)');
  const sheetRow = rowIdxOrden + 1;
  const rowResp  = await fetch(base + '/values/' + encodeURIComponent(SH.ordenes + '!A' + sheetRow + ':' + colFin + sheetRow), { headers: hdrs });
  if (!rowResp.ok) throw new Error('No se pudo leer la fila de la orden ' + numeroOrden + ' (HTTP ' + rowResp.status + ')');
  const rowData = await rowResp.json();
  if (!rowData.values || !rowData.values[0] || !rowData.values[0].length) {
    throw new Error('La fila de la orden ' + numeroOrden + ' vino vacía al leerla — se aborta para no sobrescribirla con datos en blanco');
  }
  const row = [...rowData.values[0]];
  while (row.length < headers.length) row.push('');

  // Edición simultánea (auditoría D-03): si quien edita abrió la orden
  // cuando tenía otra fecha de guardado, alguien la cambió mientras
  // tanto. Antes se escribía encima y sus cambios se perdían sin aviso.
  const iVer = headers.indexOf('ActualizadoEn'), iPor = headers.indexOf('ActualizadoPor');
  versionAntes = iVer >= 0 ? String(row[iVer] || '') : null;
  if (versionEsperada !== undefined && iVer >= 0 && String(row[iVer] || '') !== String(versionEsperada || '')) {
    const quien = (iPor >= 0 && row[iPor]) || 'Otra persona';
    const cuando = row[iVer] ? new Date(row[iVer]) : null;
    const hora = cuando && !isNaN(cuando) ? ' a las ' + cuando.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '';
    const err = new Error(quien + ' guardó cambios en la orden ' + numeroOrden + hora + ' mientras la editabas.');
    err.conflicto = { por: quien, en: row[iVer] || '' };
    throw err;
  }

  // Actualizar todos los campos (escalares Y arrays como JSON)
  Object.entries(campos).forEach(([k, v]) => {
    const ci = headers.indexOf(k);
    if (ci < 0) return;
    if (v === null || v === undefined) { row[ci] = ''; }
    else if (Array.isArray(v))         { row[ci] = JSON.stringify(v); }
    else                               { row[ci] = String(v); }
  });
  // Cada guardado deja su sello: cuándo y quién.
  sello = new Date().toISOString();
  if (iVer >= 0) row[iVer] = sello;
  if (iPor >= 0) row[iPor] = currentUser?.name || currentUser?.email || '';

  const putResp = await fetch(base + '/values/' + encodeURIComponent(SH.ordenes + '!A' + sheetRow + ':' + colFin + sheetRow) + '?valueInputOption=RAW', {
    method: 'PUT', headers: hdrs, body: JSON.stringify({ values: [row] })
  });
  if (!putResp.ok) throw new Error('No se pudo guardar la fila de la orden ' + numeroOrden + ' (HTTP ' + putResp.status + ')');
  // Esta escritura no pasa por appendHoja ni por _actualizarFilaPorClave,
  // así que tiene que invalidar la caché por su cuenta.
  // (Antes decía `sheetName`, variable inexistente en esta función: eso
  // lanzaba un ReferenceError justo aquí y abortaba el guardado de las
  // tareas/repuestos/insumos —incluida la observación interna—, que se
  // perdía al recargar desde Sheets.)
  _invalidarCacheHoja(SH.ordenes);
  return { sello, versionAntes };
}

/** Borra y vuelve a escribir las filas de una orden en una hoja auxiliar
 *  (Tareas, Repuestos, Insumos o Servicios). */
async function _reemplazarFilasOrden(numeroOrden, sheetName, colsDef, filasOFn) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  // Usa el orden REAL de columnas de la hoja (no colsDef): si la hoja
  // ya existía con columnas viejas (ej. hojas creadas antes de quitar
  // "TiempoEstimado" de TAREAS_COLS), armar las filas por posición fija
  // desalinearía los datos silenciosamente — por eso, cuando el llamador
  // pasa una función en vez de un array ya armado, se le entregan las
  // columnas reales para que arme cada fila por nombre de columna.
  const colsReales = await asegurarHoja(sheetName, colsDef);
  const filas = typeof filasOFn === 'function' ? filasOFn(colsReales) : filasOFn;
  // Leer hoja completa para encontrar filas de esta orden
  const rAll = await fetch(base + '/values/' + encodeURIComponent(sheetName + '!A:A'), { headers: hdrs });
  // Si esta lectura falla, NO se puede asumir que la orden no tiene
  // filas previas en esta hoja — seguir de largo dejaría las filas
  // viejas sin borrar y agregaría las nuevas de todos modos, duplicando
  // repuestos/insumos/servicios/tareas cada vez que se reintente
  // guardar tras un fallo transitorio.
  if (!rAll.ok) throw new Error('No se pudo leer ' + sheetName + ' para reemplazar filas de la orden (HTTP ' + rAll.status + ')');
  const dAll = await rAll.json();
  const allRows = dAll.values || [];
  // Recopilar índices de filas (1-based) que pertenecen a esta orden
  const toDelete = [];
  for (let i = 1; i < allRows.length; i++) { // skip header row (i=0)
    if (allRows[i] && allRows[i][0] === numeroOrden) toDelete.push(i + 1); // +1 = sheet row number
  }
  // Primero se agregan las filas nuevas y DESPUÉS se borran las viejas.
  // Al revés (como era antes), si el agregado fallaba —red, cuota— la
  // orden se quedaba sin sus tareas o repuestos. Así, lo peor que puede
  // pasar es que queden repetidas, y el siguiente guardado las limpia
  // (borra todas las de esta orden que había antes de agregar). Las
  // nuevas van al final de la hoja, así que no corren los números de
  // fila de las viejas.
  if (filas.length) await appendHoja(sheetName, filas);
  // Borrar de abajo hacia arriba para no desplazar índices, pero todo en
  // UN solo batchUpdate: antes se pedía el sheetId y se mandaba un
  // borrado por cada fila (2 viajes de ida y vuelta por fila), así que
  // reemplazar 20 repuestos costaba 40 peticiones. Google aplica las
  // peticiones de un batchUpdate en orden, de modo que mandarlas de
  // mayor a menor conserva la misma seguridad de índices.
  // Si no se puede obtener el sheetId o el borrado falla, se avisa con
  // un error: las nuevas ya quedaron guardadas y volver a guardar
  // limpia las viejas.
  if (toDelete.length) {
    const sheetId = await _sheetIdDeHoja(sheetName);
    if (sheetId === null) throw new Error('No se pudo obtener el ID de la hoja ' + sheetName + ' para borrar filas viejas de la orden');
    const delResp = await fetch(base + ':batchUpdate', {
      method: 'POST', headers: hdrs,
      body: JSON.stringify({ requests: toDelete
        .slice()
        .sort((a, b) => b - a)
        .map(fila => ({ deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: fila - 1, endIndex: fila }
        }}))
      })
    });
    if (!delResp.ok) throw new Error('No se pudo borrar una fila vieja de ' + sheetName + ' (HTTP ' + delResp.status + ')');
    _invalidarCacheHoja(sheetName);
  }
}

async function _sheetIdDeHoja(sheetName) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  try {
    const r = await fetch(base + '?fields=sheets.properties', { headers: hdrs });
    const d = await r.json();
    const sh = (d.sheets || []).find(s => s.properties.title === sheetName);
    return sh ? sh.properties.sheetId : null;
  } catch(e) { return null; }
}

/** Las filas de repuestos, insumos o servicios de una orden (las que tienen
 *  nombre): número, #, código, nombre, cantidad, unidad, costo y subtotal. */
function _filasMaterialesOrden(numeroOrden, lista) {
  return lista
    .filter(m => (m.nombre||'').trim())
    .map((m, i) => {
      const cant = Number(m.cantidad||0), costo = Number(m.costoUnitario||m.costoUnit||0);
      return [numeroOrden, i+1, m.codigo||'', m.nombre||'', cant, m.unidades||'und', costo, cant*costo];
    });
}

/** Las tareas, repuestos, insumos y servicios de una orden, en sus hojas. */
async function _escribirDetalleOrden(numeroOrden, campos) {
  if (campos.tareas && Array.isArray(campos.tareas)) {
    const tareasFiltradas = campos.tareas.filter(t => (t.descripcion||'').trim());
    await _reemplazarFilasOrden(numeroOrden, SH.tareas, TAREAS_COLS, (colsReales) => tareasFiltradas.map((t, i) => colsReales.map(c => {
      if (c === 'NumeroOrden') return numeroOrden;
      if (c === '#') return i + 1;
      if (c === 'Descripcion') return t.descripcion || '';
      if (c === 'TiempoReal') return t.tiempoReal || '';
      if (c === 'OK') return t.ok ? 'SI' : 'NO';
      if (c === 'Responsable') return t.responsable || '';
      if (c === 'ObservacionCierre') return t.observacionFantasma || '';
      return '';
    })));
  }

  for (const [campo, hoja, cols] of [['repuestos', SH.repuestos, REPUESTOS_COLS], ['insumos', SH.insumos, INSUMOS_COLS], ['servicios', SH.servicios, SERVICIOS_COLS]]) {
    if (Array.isArray(campos[campo])) await _reemplazarFilasOrden(numeroOrden, hoja, cols, _filasMaterialesOrden(numeroOrden, campos[campo]));
  }
}

/** La copia de este equipo queda con el mismo sello que la hoja. */
function _selloEnCopiaLocal(numeroOrden, sello, versionAntes) {
  if (!sello) return;
  const o = allOrdenes.find(x => x.NumeroOrden === numeroOrden);
  if (o) { o.ActualizadoEn = sello; o.ActualizadoPor = currentUser?.name || currentUser?.email || ''; }
  // Un guardado propio con el editor abierto (por ejemplo, el estado que
  // cambia solo al marcar una tarea) no cuenta como "otra persona": si la
  // hoja seguía como la abrió el editor, el editor sigue al día.
  const enEditor = modalOrdenId != null && allOrdenes.find(x => String(x.id) === String(modalOrdenId) || x.NumeroOrden === modalOrdenId);
  if (enEditor && enEditor.NumeroOrden === numeroOrden && versionAntes === _versionOrdenEnEditor) _versionOrdenEnEditor = sello;
}

async function actualizarOrdenEnSheets(numeroOrden, campos, { versionEsperada } = {}) {
  let sello = '', versionAntes = null;
  try {
    ({ sello, versionAntes } = await _escribirFilaOrden(numeroOrden, campos, versionEsperada));
    // ── 2. Hojas auxiliares: borrar filas anteriores de esta orden y re-insertar ──
    // Esto evita duplicación al editar/guardar varias veces la misma orden.
    await _escribirDetalleOrden(numeroOrden, campos);
  } catch(e) {
    // El error sube a quien llamó: antes se quedaba aquí y la pantalla decía
    // "guardado" aunque Google no hubiera recibido nada; al recargar, el
    // cambio desaparecía (y en un cierre, el inventario ya se había
    // descontado).
    console.warn('No se pudo actualizar en Sheets:', e.message);
    throw e;
  }
  _selloEnCopiaLocal(numeroOrden, sello, versionAntes);
  return { actualizadoEn: sello };
}

function mostrarLoginOverlay() {
  // Overlay de login sobre la UI existente
  const overlay = document.createElement('div');
  overlay.id = 'loginOverlay';
  overlay.style.cssText = `
    position:fixed;inset:0;background:var(--bg);overflow:hidden;
    display:flex;flex-direction:column;align-items:center;justify-content:center;
    z-index:9999;font-family:inherit;
  `;
  overlay.innerHTML = `
    <div class="login-marca" aria-hidden="true"></div>
    <div class="login-tarjeta" role="region" aria-labelledby="loginTitulo" style="position:relative;z-index:1;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:40px 48px;text-align:center;max-width:440px;width:90%;box-shadow:0 18px 50px rgba(2,69,122,.22)">
      <div class="login-logo logo-marca" role="img" aria-label="SolucionAIRE · atera"></div>
      <h1 id="loginTitulo" style="font-size:22px;font-weight:700;color:var(--brand);margin-bottom:8px">Sistema Integral de Gestión</h1>
      <p style="font-size:13px;color:var(--text2);margin-bottom:22px;line-height:1.5">
        Ingresa con tu número de documento y tu PIN para acceder a la aplicación.
      </p>
      <div style="text-align:left;margin-bottom:14px">
        <label for="loginDocumento" style="font-size:12px;font-weight:600;color:var(--text2);display:block;margin-bottom:4px">Número de documento</label>
        <input id="loginDocumento" type="text" inputmode="numeric" autocomplete="username" placeholder="Tu número de cédula" style="background:var(--surface);color:var(--text);width:100%;padding:10px 12px;border:1.5px solid var(--border);border-radius:8px;font-size:16px;box-sizing:border-box">
      </div>
      <div style="text-align:left;margin-bottom:8px">
        <label for="loginPin" style="font-size:12px;font-weight:600;color:var(--text2);display:block;margin-bottom:4px">PIN</label>
        <input id="loginPin" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" placeholder="6 a 8 números" style="background:var(--surface);color:var(--text);width:100%;padding:10px 12px;border:1.5px solid var(--border);border-radius:8px;font-size:16px;box-sizing:border-box">
      </div>
      <div id="loginError" style="min-height:18px;font-size:13px;color:var(--danger);margin-bottom:6px;text-align:left"></div>
      <button id="loginBtn" data-onclick="loginConDocumentoPinClick()" class="btn btn-primary btn-block">Ingresar</button>
    </div>`;
  document.body.appendChild(overlay);

  const intentarConEnter = (e) => { if (e.key === 'Enter') loginConDocumentoPinClick(); };
  document.getElementById('loginDocumento').addEventListener('keydown', intentarConEnter);
  document.getElementById('loginPin').addEventListener('keydown', intentarConEnter);
}

/** Valida documento+PIN contra el PROXY (Cloudflare Worker), que revisa la
 *  hoja "Usuarios" y devuelve un "pase de sesión" firmado con el rol — no un
 *  token de Google. Los códigos 401/403/429 traen un JSON con el motivo, así
 *  que no se lanzan como error de red: se devuelve el JSON para mostrar el
 *  mensaje. */
async function _loginPorProxy(documento, pin) {
  const resp = await fetch(PROXY_URL + '/login', {
    method: 'POST',
    body: JSON.stringify({ documento, pin }),
  });
  if (!resp.ok && ![400, 401, 403, 429].includes(resp.status)) {
    throw new Error('No se pudo contactar el servicio de login (Error ' + resp.status + ').');
  }
  return resp.json();
}

/** ¿El pase de sesión es de los que solo sirven para crear el PIN nuevo? */
function _paseDebeCambiarPin(pase) {
  try {
    const datos = String(pase || '').split('.')[1] || '';
    return JSON.parse(atob(datos.replace(/-/g, '+').replace(/_/g, '/'))).cp === true;
  } catch (_) { return false; }
}

/** ¿Ya pasaron las 12 horas del pase de sesión? (con un minuto de margen) */
function _paseVencido(pase) {
  try {
    const datos = String(pase || '').split('.')[1] || '';
    const exp = Number(JSON.parse(atob(datos.replace(/-/g, '+').replace(/_/g, '/'))).exp);
    return exp > 0 && exp * 1000 < Date.now() + 60000;
  } catch (_) { return false; }
}

/** El PIN de 4 números se adivina probando: quien entra con uno así crea
 *  uno nuevo de 6 a 8 números antes de usar la app (el proxy no deja hacer
 *  nada más hasta entonces). pinActual es el que acaba de escribir al
 *  entrar; si no se sabe, se le pide. */
let _creandoPin = false;
async function _crearPinNuevo(pinActual) {
  if (_creandoPin) return;
  _creandoPin = true;
  let error = '';
  try {
    for (;;) {
      const campos = [];
      if (!pinActual) campos.push({ nombre: 'actual', etiqueta: 'Tu PIN actual', tipo: 'pin', requerido: true });
      campos.push({ nombre: 'nuevo', etiqueta: 'PIN nuevo (de 6 a 8 números)', tipo: 'pin', requerido: true },
        { nombre: 'repetir', etiqueta: 'Escribe otra vez el PIN nuevo', tipo: 'pin', requerido: true });
      const d = await pedirDatos({
        titulo: 'Crea tu PIN nuevo',
        texto: (error ? error + '\n\n' : '') + 'Por seguridad, el PIN ahora es de 6 a 8 números. Escoge uno que solo tú sepas: '
          + 'que no sea parte de tu documento ni números seguidos o repetidos.',
        campos, aceptar: 'Guardar PIN', cancelar: 'Salir',
        validar: x => !/^\d{6,8}$/.test(String(x.nuevo).trim()) ? 'El PIN nuevo debe tener de 6 a 8 números.'
          : String(x.nuevo).trim() !== String(x.repetir).trim() ? 'Los dos PIN nuevos no son iguales.' : null,
      });
      if (!d) { cerrarSesion(true); return; }
      let resp, datos = {};
      try {
        resp = await fetch(PROXY_URL + '/cambiar-pin', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({ pinActual: pinActual || String(d.actual).trim(), pinNuevo: String(d.nuevo).trim() }),
        });
        try { datos = await resp.json(); } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
      } catch (e) { error = 'No se pudo guardar el PIN (' + e.message + '). Revisa la conexión e intenta de nuevo.'; continue; }
      if (resp.ok && datos.ok && datos.session) {
        try { sessionStorage.setItem('gToken', datos.session); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
        aviso('PIN nuevo guardado. Desde ahora entras con él.', 'exito');
        location.reload();
        return;
      }
      if (resp.status === 401 && /actual/i.test(datos.mensaje || '')) pinActual = '';
      else if (resp.status === 401) { cerrarSesion(true); return; }
      error = datos.mensaje || ('No se pudo guardar el PIN (error ' + resp.status + ').');
    }
  } finally {
    _creandoPin = false;
  }
}

async function loginConDocumentoPinClick() {
  const documento = document.getElementById('loginDocumento').value.trim();
  const pin       = document.getElementById('loginPin').value.trim();
  const errorEl   = document.getElementById('loginError');
  const btn       = document.getElementById('loginBtn');
  errorEl.textContent = '';

  if (!documento || !pin) { errorEl.textContent = 'Escribe tu documento y tu PIN.'; return; }

  btn.disabled = true; btn.textContent = 'Verificando…';
  try {
    const data = await _loginPorProxy(documento, pin);
    if (!data.ok) { errorEl.textContent = data.error || data.mensaje || 'Documento o PIN incorrecto.'; return; }

    currentUser = {
      name: data.nombre || documento,
      email: documento, // no hay correo de Google — se usa el documento como identificador
      initials: (data.nombre || documento).split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(),
    };
    usuarioRol = _rolValido(data.rol);
    try {
      sessionStorage.setItem('gUser', JSON.stringify(currentUser));
      // El "token" que guarda la app ahora es el PASE DE SESIÓN del proxy
      // (firmado, con el rol), no un token de Google.
      sessionStorage.setItem('gToken', data.session);
      sessionStorage.setItem('gRol', usuarioRol);
      if (data.cambiarPin) {
        googleAccessToken = data.session;
        await _crearPinNuevo(pin);
        return;
      }
    } catch (_) {
      errorEl.textContent = 'Este navegador tiene bloqueado guardar datos de este sitio (navegación privada estricta o cookies bloqueadas). Ábrelo en una ventana normal para poder entrar.';
      return;
    }
    location.reload();
  } catch (e) {
    errorEl.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Ingresar';
  }
}

function mostrarIndicadorStorage(sheetsOk) {
  const el = document.getElementById('storageIndicator');
  if (!el) return;
  const pendientes = allOrdenes.filter(o => o._pendienteSync).length;

  if (pendientes > 0) {
    el.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><path d="M22.61 16.95A5 5 0 0 0 18 10h-1.26a8 8 0 0 0-7.05-6M5 5a8 8 0 0 0 4 15h9a5 5 0 0 0 1.7-.3"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg> ${pendientes} orden(es) pendiente(s) de subir · <button data-onclick="intentarSincronizarPendientes()" style="background:none;border:none;color:var(--accent-tx);cursor:pointer;font-size:10px;text-decoration:underline;font-family:inherit">Sincronizar ahora</button>`;
  } else if (sheetsOk) {
    el.innerHTML = '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent2)"></span> Google Sheets conectado';
  } else {
    const n = cargarLocal().length;
    el.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> Local (${n} órdenes) · <button data-onclick="borrarDatosLocales()" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:10px;text-decoration:underline;font-family:inherit">Limpiar</button>`;
  }
  // En celular solo se ve el punto o el ícono: el texto queda al tocarlo/pasar el mouse.
  el.title = el.textContent.trim();
}

async function borrarDatosLocales() {
  if (!(await confirmarAccion({
    titulo: '¿Borrar las órdenes guardadas en este equipo?',
    texto: 'Se borran todas las órdenes guardadas localmente. Esta acción no se puede deshacer.',
    aceptar: 'Borrar órdenes', peligro: true }))) return;
  localStorage.removeItem(LS_KEY);
  allOrdenes = [];
  actualizarContadorTab();
  filtrarOrdenes();
  mostrarIndicadorStorage(false);
}
