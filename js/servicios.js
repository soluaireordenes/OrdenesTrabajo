// Catálogo de servicios (mano de obra).
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════════════════════
   SERVICIOS — catálogo código → nombre para mano de obra/servicios
   de terceros. Vive en la misma hoja de cálculo de inventario de
   cada sede (pestaña "Servicios"), pero sin stock ni lotes.
══════════════════════════════════════════════════════════════ */
/** Cada código de servicio puede tener varios registros (uno por cada
 *  fecha en que cambió el precio) — por eso se agrupan por código y se
 *  expone tanto el más reciente (para el autocompletado en Órdenes) como
 *  el historial completo (para la sección "Lotes"). */
async function obtenerServiciosInventarioDirecto(sede) {
  const spreadsheetId = _invSpreadsheetId(sede);
  const filas = await _invGetPestana(spreadsheetId, 'Servicios!A2:F100000');
  const porCodigo = new Map();
  filas.filter(row => row[0] && row[1]).forEach(row => {
    const codigo = row[0].toString().trim();
    const entrada = {
      nombre: row[1] || '',
      descripcion: row[2] || '',
      precioUnitario: parseFloat(row[3]) || 0,
      fecha: row[4] || '',
      proveedor: row[5] || '',
    };
    if (!porCodigo.has(codigo)) porCodigo.set(codigo, []);
    porCodigo.get(codigo).push(entrada);
  });
  const servicios = [];
  porCodigo.forEach((historial, codigo) => {
    historial.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
    const ultima = historial[historial.length - 1];
    servicios.push({
      codigo, nombre: ultima.nombre, descripcion: ultima.descripcion,
      precioUnitario: ultima.precioUnitario, fecha: ultima.fecha, proveedor: ultima.proveedor,
      historial,
    });
  });
  return servicios.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

async function registrarServicioInventarioDirecto(sede, servicio) {
  const spreadsheetId = _invSpreadsheetId(sede);
  await _invAsegurarHoja(spreadsheetId, 'Servicios', INV_SERVICIOS_COLS);

  const codigo = (servicio.codigo || '').toString().trim().toUpperCase();
  const nombre = (servicio.nombre || '').toString().trim().toUpperCase();
  if (!codigo || !nombre) throw new Error('Código y nombre son obligatorios');

  const fila = [
    codigo, nombre, servicio.descripcion || '',
    Math.max(0, parseFloat(servicio.precioUnitario) || 0),
    servicio.fecha || _isoLocal(new Date()),
    servicio.proveedor || '',
  ];
  await _invAppend(spreadsheetId, 'Servicios', [fila]);
}

/** Antes esta función sumaba/restaba Ingresos y Salidas en línea recta
 *  (sin pasar por lotes), lo que puede quedar en desacuerdo con el stock
 *  que muestra el Dashboard (obtenerStockInventarioDirecto, que sí usa
 *  lotes FIFO): si en el historial de un producto alguna vez se registró
 *  una Salida por más de lo que en verdad había disponible en ese momento
 *  (ej. una edición manual de la hoja, una importación, o una versión
 *  anterior sin esta misma validación), la suma en línea recta puede
 *  quedar momentáneamente negativa y luego "recuperarse" con un ingreso
 *  posterior — mientras que los lotes FIFO nunca dejan un lote en
 *  negativo, así que ese exceso de consumo se pierde para siempre en vez
 *  de arrastrarse. El resultado: el Dashboard mostraba stock disponible,
 *  pero registrar una Salida de esa misma cantidad fallaba con "Stock
 *  insuficiente" porque este cálculo daba un número más bajo. Ahora usa
 *  los MISMOS lotes FIFO que el Dashboard, para que la validación nunca
 *  contradiga lo que el usuario está viendo en pantalla. */
function _invStockDeMovimientos(movimientos, codigo) {
  const lotes = _agruparLotesFIFO(movimientos).get(codigo.toUpperCase()) || [];
  const cantidad = lotes.reduce((s, l) => s + l.restante, 0);
  return Math.max(0, Math.round(cantidad * 100) / 100);
}

/** Cuánto de una salida NO encontraría lote en su propia fecha.
 *
 *  Los lotes se consumen en orden de fecha. Una salida fechada ANTES del
 *  ingreso que la cubre (por ejemplo, el ingreso se registró con la fecha
 *  de la factura, posterior al uso) se procesa cuando ese lote todavía no
 *  existe, y la parte que no alcanza se pierde: el stock queda más alto de
 *  lo real. Se simula el cálculo con la salida incluida y se compara cuánto
 *  bajó el stock con lo que se quería sacar. 0 = cuadra. */
function _invConsumoSinLoteEnSuFecha(movimientos, codigo, fecha, tipo, cantidad) {
  const antes = _invStockDeMovimientos(movimientos, codigo);
  const despues = _invStockDeMovimientos(movimientos.concat([[codigo, fecha, tipo, cantidad]]), codigo);
  return Math.max(0, Math.round((cantidad - (antes - despues)) * 100) / 100);
}

// ── Bloqueo (mutex) de inventario por sede — Sheets no ofrece transacciones,
//    así que sin esto dos personas descontando el mismo producto casi al
//    mismo tiempo pueden leer el mismo stock, pasar ambas la validación de
//    "hay suficiente" y terminar sobregirando el inventario sin que quede
//    registrado. Se usa la celda Config!B1 (la A1 ya la usa la clave de
//    sede) como mutex "último en escribir gana": cada intento escribe su
//    propio token con una expiración y, tras una pausa, vuelve
//    a leer la celda — si todavía dice su token, ganó la carrera (porque
//    Sheets serializa las escrituras, así que solo un token puede quedar
//    como valor final); si no, algún otro cliente ganó y hay que reintentar. ──
function _tokenAleatorio() {
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  return Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function _invSetCelda(spreadsheetId, rango, valor) {
  const resp = await fetch(`${SHEETS_API}/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(rango)}?valueInputOption=RAW`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [[valor]] }),
  });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!resp.ok) { const t = await resp.text(); throw new Error('Error escribiendo el bloqueo de inventario: ' + t); }
}

// Cuánto dura el bloqueo si quien lo tomó no lo suelta (se cayó la señal,
// se cerró la pestaña). Antes eran 6 s, y un par de reintentos por cupo
// (429) dentro del movimiento bastaban para que venciera a la mitad y otro
// celular entrara al mismo tiempo. 30 s cubre los reintentos; un bloqueo
// abandonado igual se libera solo.
const INV_LOCK_VIGENCIA_MS = 30000;
// Pausa antes de volver a leer la celda. Con 200 ms, una escritura de otro
// celular que venía en camino podía llegar DESPUÉS de esa relectura y los
// dos se creían dueños. Con más margen, el último en escribir ya quedó.
const INV_LOCK_PAUSA_MS = 700;

async function _invLeerLock(spreadsheetId) {
  const celda = await _invGet(spreadsheetId, 'Config!B1:B1');
  return (celda[0] && celda[0][0]) ? celda[0][0].toString() : '';
}

async function _invAdquirirLock(spreadsheetId, timeoutMs = 20000) {
  const token = _tokenAleatorio();
  const desde = Date.now();
  while (Date.now() - desde < timeoutMs) {
    const actual = await _invLeerLock(spreadsheetId);
    const expiraActual = parseInt(actual.split(':')[1], 10) || 0;
    if (!actual || Date.now() > expiraActual) {
      await _invSetCelda(spreadsheetId, 'Config!B1', `${token}:${Date.now() + INV_LOCK_VIGENCIA_MS}`);
      await new Promise(r => setTimeout(r, INV_LOCK_PAUSA_MS));
      if ((await _invLeerLock(spreadsheetId)).startsWith(token + ':')) return token;
    }
    await new Promise(r => setTimeout(r, 250 + Math.random() * 400));
  }
  throw new Error('El inventario está ocupado por otro movimiento. Intenta de nuevo en unos segundos.');
}

/** Justo antes de escribir el movimiento: ¿el bloqueo sigue siendo nuestro?
 *  Si venció o alguien más lo tomó mientras se calculaba el stock, se aborta
 *  en vez de escribir con un stock que pudo haber cambiado. */
async function _invConfirmarLock(spreadsheetId, token) {
  if (!(await _invLeerLock(spreadsheetId)).startsWith(token + ':')) {
    throw new Error('Otro movimiento entró al inventario al mismo tiempo. No se registró nada: intenta de nuevo.');
  }
}

async function _invLiberarLock(spreadsheetId, token) {
  try {
    const actual = await _invLeerLock(spreadsheetId);
    if (actual.startsWith(token + ':')) await _invSetCelda(spreadsheetId, 'Config!B1', '');
  } catch (e) { console.warn('No se pudo liberar el bloqueo de inventario (expirará solo):', e.message); }
}

/* ── CAMBIO DIRECTO EN LA HOJA DE VIDA ──
   Una pieza pequeña (un empaque, un fusible) a veces se cambia sin orden
   de trabajo. Esa salida se marca con el documento "Hoja de Vida": se
   descuenta del inventario con destino al equipo, como cualquier salida, y
   además guarda lo que costó (lo que sale de los lotes más antiguos, FIFO)
   en su Precio Unitario. Con eso la Hoja de Vida y el Histórico del equipo
   la muestran, y el Dashboard la suma al gasto del equipo. Las salidas de
   las órdenes no llevan esta marca: su costo ya va en la orden y no se
   cuenta dos veces. */
const INV_DOC_HOJA_VIDA = 'Hoja de Vida';

/** Lo que cuesta sacar `cantidad` de un producto ahora: se consume de los
 *  lotes más antiguos con existencia, como lo hace el inventario. */
function _invCostoFifoSalida(movimientos, codigo, cantidad) {
  const lotes = (_agruparLotesFIFO(movimientos).get(codigo.toUpperCase()) || []).filter(l => l.restante > 0.0001);
  let porSacar = cantidad, costo = 0;
  for (const l of lotes) {
    if (porSacar <= 0) break;
    const toma = Math.min(l.restante, porSacar);
    costo += toma * l.precio;
    porSacar -= toma;
  }
  return Math.round(costo * 100) / 100;
}

async function registrarMovimientoInventarioDirecto(sede, mov) {
  const spreadsheetId = _invSpreadsheetId(sede);
  await _invAsegurarHoja(spreadsheetId, 'Movimientos', INV_MOVIMIENTOS_COLS);

  const codigo   = (mov.codigo || '').toString().trim().toUpperCase();
  const cantidad = parseFloat(mov.cantidad) || 0;
  const tipo     = (mov.tipo || '').toString().trim().toUpperCase();
  if (!codigo || cantidad <= 0) throw new Error('Código y cantidad son obligatorios');
  if (!INV_TIPOS_MOVIMIENTO.includes(tipo)) throw new Error('Tipo de movimiento inválido: ' + tipo);
  const aHojaDeVida = !!mov.hojaDeVida;
  if (aHojaDeVida && (tipo !== 'SALIDA' || !String(mov.equipo || '').trim())) {
    throw new Error('Solo una salida con equipo destino puede ir a la Hoja de Vida.');
  }

  const productos = await _invGetPestana(spreadsheetId, 'Productos!A2:A100000');
  if (!productos.some(r => (r[0] || '').toString().trim().toUpperCase() === codigo)) {
    throw new Error('El producto no existe. Regístrelo primero.');
  }

  const lockToken = await _invAdquirirLock(spreadsheetId);
  try {
    const movimientos = await _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000');
    const stockActual = _invStockDeMovimientos(movimientos, codigo);
    if (tipo === 'SALIDA' || tipo === 'AJUSTE_NEGATIVO') {
      if (stockActual < cantidad) {
        throw new Error(`Stock insuficiente. Disponible: ${stockActual}, Solicitado: ${cantidad}`);
      }
      const fechaMov = mov.fecha || _isoLocal(new Date());
      const sinLote = _invConsumoSinLoteEnSuFecha(movimientos, codigo, fechaMov, tipo, cantidad);
      if (sinLote > 0) {
        throw new Error(`Hoy sí hay stock, pero el ${fmtFecha(fechaMov)} todavía no había entrado el que cubre esta salida `
          + `(faltarían ${sinLote}). Revisa la fecha de la salida, o registra primero el ingreso con su fecha real.`);
      }
    }

    let stockResultante = stockActual;
    if (tipo === 'INGRESO' || tipo === 'AJUSTE_POSITIVO') stockResultante += cantidad;
    else stockResultante -= cantidad;
    stockResultante = Math.max(0, stockResultante);
    // Cambio directo en la Hoja de Vida: lo que costó, por unidad. Con seis
    // decimales, para que cantidad × precio vuelva a dar el total exacto
    // (3 de un total de $4.000 son $1.333,333333, no $1.333,33).
    const costoUnitario = aHojaDeVida ? Math.round(_invCostoFifoSalida(movimientos, codigo, cantidad) / cantidad * 1e6) / 1e6 : '';

    const fila = [
      codigo,
      mov.fecha || _isoLocal(new Date()),
      tipo,
      cantidad,
      (typeof currentUser !== 'undefined' && currentUser?.email) || 'Sistema',
      new Date().toISOString(),
      mov.responsable || '',
      mov.equipo || '',
      mov.observaciones || '',
      stockResultante,
      (tipo === 'INGRESO' || tipo === 'AJUSTE_POSITIVO') ? (Math.max(0, parseFloat(mov.precioUnitario) || 0)) : costoUnitario,
      aHojaDeVida ? INV_DOC_HOJA_VIDA : (mov.tipoDocumento || ''),
      aHojaDeVida ? '' : (mov.numeroDocumento || ''),
    ];
    await _invConfirmarLock(spreadsheetId, lockToken);
    await _invAppend(spreadsheetId, 'Movimientos', [fila]);
    return { stockResultante, costoUnitario };
  } finally {
    await _invLiberarLock(spreadsheetId, lockToken);
  }
}

/** Carga de una vez lo que se contó en bodega al recibir una sede: crea los
 *  productos que no existan y registra un INGRESO por cada uno, marcado
 *  como inventario inicial del empalme. Producto por producto con
 *  registrarMovimientoInventarioDirecto serían unas ocho peticiones cada
 *  uno, y con un conteo de cien productos se agota el cupo de Google; así
 *  son unas diez en total, con un solo bloqueo del inventario.
 *  items: [{ codigo, nombre, cantidad, unidad, precio, ubicacion, tipo }] */
async function registrarConteoInicialInventarioDirecto(sede, items, responsable) {
  const spreadsheetId = _invSpreadsheetId(sede);
  const limpios = items.map(it => ({
    codigo: String(it.codigo || '').trim().toUpperCase(),
    nombre: String(it.nombre || '').trim().toUpperCase(),
    cantidad: parseFloat(it.cantidad) || 0,
    unidad: String(it.unidad || '').trim() || 'Unidades',
    precio: Math.max(0, parseFloat(it.precio) || 0),
    ubicacion: String(it.ubicacion || '').trim(),
    tipo: ['Insumos', 'Repuestos', 'Seguridad', 'Herramienta'].includes(it.tipo) ? it.tipo : '',
  }));
  if (!limpios.length) throw new Error('No hay productos para cargar.');
  limpios.forEach((p, i) => {
    if (!p.codigo || !p.nombre) throw new Error(`Fila ${i + 1}: falta el código o el nombre.`);
    if (!(p.cantidad > 0)) throw new Error(`Fila ${i + 1}: la cantidad debe ser mayor que cero.`);
  });
  const repetido = limpios.find((p, i) => limpios.findIndex(q => q.codigo === p.codigo) !== i);
  if (repetido) throw new Error(`El código ${repetido.codigo} está repetido en la lista.`);

  await _invAsegurarHoja(spreadsheetId, 'Productos', INV_PRODUCTOS_COLS);
  await _invAsegurarHoja(spreadsheetId, 'Movimientos', INV_MOVIMIENTOS_COLS);

  const existentes = new Set((await _invGetPestana(spreadsheetId, 'Productos!A2:A100000'))
    .map(r => String(r[0] || '').trim().toUpperCase()).filter(Boolean));
  const nuevos = limpios.filter(p => !existentes.has(p.codigo));
  const ahora = new Date().toISOString();
  if (nuevos.length) {
    await _invAppend(spreadsheetId, 'Productos', nuevos.map(p => [
      p.codigo, p.nombre, p.unidad, 'General', 0, ahora, p.precio, p.tipo, p.ubicacion, '',
    ]));
  }

  const lockToken = await _invAdquirirLock(spreadsheetId);
  try {
    const movimientos = await _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000');
    const fecha = _isoLocal(new Date());
    const usuario = (typeof currentUser !== 'undefined' && currentUser?.email) || 'Sistema';
    const filas = limpios.map(p => [
      p.codigo, fecha, 'INGRESO', p.cantidad, usuario, ahora, responsable || '', '',
      EMPALME_OBS_BODEGA, Math.round((_invStockDeMovimientos(movimientos, p.codigo) + p.cantidad) * 100) / 100,
      p.precio, '', '',
    ]);
    await _invConfirmarLock(spreadsheetId, lockToken);
    await _invAppend(spreadsheetId, 'Movimientos', filas);
  } finally {
    await _invLiberarLock(spreadsheetId, lockToken);
  }
  return { productosNuevos: nuevos.length, ingresos: limpios.length };
}

async function obtenerHistorialInventarioDirecto(sede, filtros) {
  filtros = filtros || {};
  const spreadsheetId = _invSpreadsheetId(sede);
  const [productos, movimientos] = await Promise.all([
    _invGetPestana(spreadsheetId, 'Productos!A2:B100000'),
    _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000'),
  ]);
  const prodMap = {};
  productos.forEach(r => { if (r[0]) prodMap[r[0].toString().trim().toUpperCase()] = r[1] || ''; });

  return movimientos.filter(row => row[0] && row[1]).map(row => ({
    codigo: row[0], fecha: row[1], tipo: (row[2] || '').toUpperCase(), cantidad: parseFloat(row[3]) || 0,
    usuario: row[4] || '', responsable: row[6] || '', equipo: row[7] || '', observaciones: row[8] || '',
    precioUnitario: parseFloat(row[10]) || 0, tipoDocumento: row[11] || '', numeroDocumento: row[12] || '',
    producto: prodMap[row[0].toString().trim().toUpperCase()] || 'Producto no encontrado',
  })).filter(m => {
    if (filtros.tipo && m.tipo !== filtros.tipo.toUpperCase()) return false;
    if (filtros.codigo && m.codigo.toString().trim().toUpperCase() !== filtros.codigo.toString().trim().toUpperCase()) return false;
    // Se compara el DÍA local ('YYYY-MM-DD'). new Date('2026-10-15') es la
    // medianoche UTC = 7 p.m. del día anterior en Colombia: el filtro dejaba
    // por fuera los movimientos del día "Desde" y metía los del día
    // siguiente al "Hasta".
    if (filtros.fechaDesde || filtros.fechaHasta) {
      const f = _fechaLocalDesdeString(m.fecha);
      if (!isNaN(f)) {
        const dia = _isoLocal(f);
        if (filtros.fechaDesde && dia < filtros.fechaDesde) return false;
        if (filtros.fechaHasta && dia > filtros.fechaHasta) return false;
      }
    }
    return true;
  }).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

// ── VALIDACIÓN DE CLAVE DE SEDE, SIN APPS SCRIPT ──
// La clave real nunca viaja ni se guarda en texto plano — se guarda un
// "hash" (huella digital, imposible de revertir) en la pestaña "Config"
// de la hoja de inventario de cada sede (celda A1), y aquí se compara
// huella contra huella, nunca la clave en sí.
async function _sha256Hex(texto) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Valida la clave de una sede en el proxy (POST /sede): el hash de
 *  Config!A1 ya no sale de la hoja ni llega al navegador, y el proxy cuenta
 *  los intentos fallidos. Devuelve true/false; lanza error si no se pudo
 *  comprobar (sin señal, demasiados intentos, sede sin clave). */
async function validarClaveSedeDirecto(sede, clave) {
  const spreadsheetId = _invSpreadsheetId(sede);
  const resp = await fetch(PROXY_URL + '/sede', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ spreadsheetId, clave }),
  });
  let datos = {};
  try { datos = await resp.json(); } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
  // Proxy todavía sin la ruta /sede (se publica a mano en Cloudflare): se
  // usa la comprobación anterior hasta que esté.
  if (resp.status === 404 && /Ruta no encontrada/i.test(datos.mensaje || '')) return _validarClaveSedeLocal(spreadsheetId, clave);
  if (resp.ok && datos.ok) {
    if (datos.paseSede) { try { sessionStorage.setItem('paseSede', JSON.stringify({ sede, pase: datos.paseSede })); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ } }
    return true;
  }
  if (resp.status === 401 && /Contraseña incorrecta/i.test(datos.mensaje || '')) return false;
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('La sesión venció — vuelve a iniciar sesión'); }
  throw new Error(datos.mensaje || ('el proxy respondió ' + resp.status));
}

/** El pase de sede guardado, si es de la sede en la que se está trabajando. */
function _paseSedeActual() {
  try {
    const p = JSON.parse(sessionStorage.getItem('paseSede') || 'null');
    return p && p.sede === operacionActual && operacionAutenticada ? String(p.pase || '') : '';
  } catch (_) { return ''; }
}

/** Un 403 del proxy puede pedir la clave de la sede (sede: true) o el PIN
 *  nuevo (cambiarPin: true). Se pregunta una sola vez, aunque fallen varias
 *  peticiones juntas. La clave solo se vuelve a pedir si la hoja era de la
 *  sede en la que se está trabajando. */
async function _revisarAvisoDelProxy(resp, url) {
  let datos = {};
  try { datos = await resp.json(); } catch (_) { return; }
  if (datos.cambiarPin) { _crearPinNuevo(''); return; }
  if (!datos.sede) return;
  const hoja = (url.match(/\/v4\/spreadsheets\/([^/?:]+)/) || [])[1];
  const deEstaSede = [GOOGLE_CONFIG.spreadsheetId, INVENTARIO_SHEETS[operacionActual]].includes(hoja);
  if (deEstaSede) _volverAPedirClaveSede();
}

let _pidiendoClaveSede = false;
async function _volverAPedirClaveSede() {
  if (_pidiendoClaveSede || !operacionAutenticada) return;
  _pidiendoClaveSede = true;
  operacionAutenticada = false;
  try { sessionStorage.removeItem('operacionAutenticada'); sessionStorage.removeItem('paseSede'); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  aviso('Por seguridad, escribe otra vez la clave de la sede.', 'info', { guardar: false });
  try { await seleccionarOperacion(operacionActual); } finally { _pidiendoClaveSede = false; }
}

/** Comprobación anterior (el navegador lee el hash). Solo se usa mientras
 *  el proxy publicado no tenga /sede; con el proxy nuevo, un operario ya no
 *  puede leer Config!A1. */
async function _validarClaveSedeLocal(spreadsheetId, clave) {
  const filas = await _invGet(spreadsheetId, 'Config!A1:A1');
  const hashGuardado = (filas[0] && filas[0][0]) ? filas[0][0].toString().trim() : '';
  if (!hashGuardado) throw new Error('Esta sede aún no tiene configurada su clave de acceso (falta la pestaña "Config", celda A1, con el hash).');
  const hashIngresado = await _sha256Hex(clave);
  return hashIngresado === hashGuardado;
}
