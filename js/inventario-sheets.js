// Inventario por operación: lectura y escritura en Google Sheets.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   INVENTARIO POR OPERACIÓN
   Cada sede tiene su propio Apps Script (Web App)
   con su propia hoja de Productos/Movimientos.
   ► Pega aquí la URL "/exec" de cada Apps Script
     una vez lo despliegues como Web App.
══════════════════════════════════════════════ */
// ⚠️ INVENTARIO_CONFIG (Apps Script) — YA NO SE USA. Se deja comentado
// solo como referencia histórica; el inventario ahora habla directo con
// Google Sheets (ver INVENTARIO_SHEETS más abajo), sin pasar por Apps Script.
// const INVENTARIO_CONFIG = {
//   zipaquira: 'https://script.google.com/macros/s/AKfycbwlCXJRAmqTUOkD0T9JTUNO0JNTBVSUgnK_LxPYXQueGhmADIKpKOtMNLn9CguLBLjz/exec',
//   soacha:    'https://script.google.com/macros/s/AKfycbygFzy4G_Iy_DA4PRRU7vhm7eBnkahfzIzXkwO2p_bfMrrgm3ggQuD4KdosIVXN4pgmxA/exec',
//   antioquia: 'https://script.google.com/macros/s/AKfycbwxgaViJVFOH7SiZhGG9JmjGAokapALoFsrkiQyA_cKKbtgiz4zORPSBT28mXw9NL_ZUw/exec',
//   mexico:    'https://script.google.com/macros/s/AKfycbxazUEsZmHo7XddMlwugP2NL-b9HfYVqglV1LId9wMG5GHz5xM4iH0VaFIt6BNIrLyO/exec',
//   peru:      'https://script.google.com/macros/s/AKfycbxjTe-hz1bTaEY36OtBkaa-lbsyL7NsO-WFab51pyLWPYUZNzAVxLc0brL9Nypja0If/exec',
// };

/* ══════════════════════════════════════════════════════════════
   INVENTARIO — MIGRADO A GOOGLE SHEETS DIRECTO (SIN APPS SCRIPT)
   ══════════════════════════════════════════════════════════════
   Cada sede sigue con su propia hoja de cálculo de inventario,
   totalmente separada de las demás e independiente de la hoja de
   Órdenes de Trabajo — pero ahora se lee y se escribe con la MISMA
   API de Google Sheets que ya usa el resto del sistema, sin pasar
   por ningún Apps Script externo. Esto elimina de raíz el problema
   de hoy (Google bloqueando su propia pantalla dentro de un iframe).
══════════════════════════════════════════════════════════════ */

// Pega aquí el ID real de la hoja de cálculo de INVENTARIO de cada sede
// (lo encuentras en la línea "SPREADSHEET_ID" del Apps Script viejo de
// cada una — cada sede tiene el suyo propio, no lo mezcles con el de Órdenes).
const INVENTARIO_SHEETS = {
  zipaquira: '1cqfk7gKRX4MfnHnPEZy7WGOunwT7kYLfJ14_W10Wh3s',
  zipaquira2:'14yHP8GGumzc6c4CfAlLjTtnqJoWU8ATfQ3d1DAAafUk',
  soacha:    '1WpunyOSCJDDoIHgz-JKmJ_uNkHCloCQtIM36lm1RWdk',
  antioquia: '1Dj12a7g7s25A6bTb-oR54-FQY9qs0ffFHDtNq64q4fk',
  mexico:    '1TEwFSN-p-XcPiKHqiv-dqp8B2eefB-0Ecui5KcFU_VI',
  peru:      '1CsrOhNBFQN_6vpbo-QqzbJJIx2qtY1CdQeTGwR3EPDQ',
};

const INV_PRODUCTOS_COLS   = ['Código','Nombre','Unidad','Grupo','Stock Mínimo','Fecha Creación','Precio Unitario','Tipo','Ubicacion','Proveedor'];
const INV_MOVIMIENTOS_COLS = ['Código','Fecha','Tipo','Cantidad','Usuario','Timestamp','Responsable','Equipo Destino','Observaciones','Stock Resultante','PrecioUnitario','TipoDocumento','NumeroDocumento'];
// Servicios (mano de obra/servicios de terceros) — a diferencia de
// Productos, NO tienen stock: es un catálogo código → nombre, pero SÍ
// admite varios registros por código (uno por cada fecha en que cambió
// el precio), igual que los lotes de Productos — solo que aquí no hay
// cantidad ni consumo FIFO, cada registro es simplemente un precio
// vigente desde su fecha, con su proveedor asociado.
const INV_SERVICIOS_COLS = ['Código','Nombre','Descripcion','Precio Unitario','Fecha','Proveedor'];
const INV_TIPOS_MOVIMIENTO = ['INGRESO','SALIDA','AJUSTE_POSITIVO','AJUSTE_NEGATIVO'];

function _invSpreadsheetId(sede) {
  const id = INVENTARIO_SHEETS[sede];
  if (!id || id.startsWith('PEGA_AQUI')) {
    throw new Error('El inventario de esta sede aún no está configurado (falta el ID de su hoja de cálculo).');
  }
  return id;
}

// ── Helpers genéricos de Sheets API para inventario — cada uno recibe el
//    spreadsheetId de forma explícita, porque cada sede usa una hoja distinta
//    (a diferencia de Órdenes, que siempre usa GOOGLE_CONFIG.spreadsheetId). ──
async function _invGet(spreadsheetId, rango) {
  const resp = await fetch(`${SHEETS_API}/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(rango)}`,
    { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!resp.ok) {
    const t = await resp.text();
    const err = new Error('Error leyendo inventario: ' + t);
    err.status = resp.status; // _invAsegurarHoja lo usa para distinguir "la pestaña no existe" (400) de errores reales (429, 500...)
    throw err;
  }
  const d = await resp.json();
  return d.values || [];
}

/** Lee una pestaña de datos del inventario y, si todavía no existe, la da
 *  por vacía. Una sede nueva arranca con la hoja en blanco: Productos,
 *  Movimientos y Servicios se crean con su primer registro
 *  (_invAsegurarHoja). Antes, abrir el inventario de esa sede fallaba con
 *  "Unable to parse range: Productos!…" en vez de mostrarlo vacío. */
async function _invGetPestana(spreadsheetId, rango) {
  try {
    return await _invGet(spreadsheetId, rango);
  } catch (e) {
    if (e.status === 400 && /Unable to parse range/i.test(e.message)) return [];
    throw e;
  }
}

async function _invAppend(spreadsheetId, hoja, rows) {
  if (!rows || !rows.length) return;
  const colFin = numToCol(rows[0].length - 1);
  const url = `${SHEETS_API}/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(hoja + '!A:' + colFin)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
  const resp = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ values: rows }) });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!resp.ok) { const t = await resp.text(); throw new Error('Error guardando en inventario: ' + t); }
  _invalidarStockPantalla(); // un producto o movimiento nuevo cambia el stock
}

/* Stock para MOSTRAR (Dashboard, Stock, autocompletado de la orden, lista de
   productos de Reportes). Antes cada cambio de pestaña volvía a leer
   Productos y Movimientos completos, y el caché del autocompletado no vencía
   nunca: después de cerrar una orden seguía mostrando el stock de antes.
   Ahora dura 30 s y se borra con cualquier escritura al inventario. Lo que
   DESCUENTA o valida existencias sigue leyendo directo y fresco
   (obtenerStockInventarioDirecto). */
const STOCK_PANTALLA_MS = 30000;
const _stockPantalla = {}; // sede -> { ms, promesa }

function _stockInventarioParaPantalla(sede) {
  const c = _stockPantalla[sede];
  if (c && Date.now() - c.ms < STOCK_PANTALLA_MS) return c.promesa;
  const promesa = obtenerStockInventarioDirecto(sede);
  _stockPantalla[sede] = { ms: Date.now(), promesa };
  // Un error no se guarda: la próxima vez se vuelve a intentar.
  promesa.catch(() => { if (_stockPantalla[sede]?.promesa === promesa) delete _stockPantalla[sede]; });
  return promesa;
}

/** Los cambios directos en la Hoja de Vida de una sede: las salidas con el
 *  documento "Hoja de Vida". Cada uno con su producto, su tipo (Repuestos,
 *  Insumos…) y su costo. Se guarda unos segundos, como el stock. */
const _cambiosDirectosPantalla = {};
function _cambiosDirectosHVD(sede) {
  const c = _cambiosDirectosPantalla[sede];
  if (c && Date.now() - c.ms < STOCK_PANTALLA_MS) return c.promesa;
  const promesa = (async () => {
    const spreadsheetId = _invSpreadsheetId(sede);
    const [productos, movimientos] = await Promise.all([
      _invGetPestana(spreadsheetId, 'Productos!A2:H100000'),
      _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000'),
    ]);
    const prod = {};
    productos.forEach(r => { if (r[0]) prod[String(r[0]).trim().toUpperCase()] = { nombre: r[1] || '', tipo: r[7] || '' }; });
    return movimientos
      .filter(r => r[0] && String(r[2] || '').trim().toUpperCase() === 'SALIDA' && String(r[11] || '').trim() === INV_DOC_HOJA_VIDA && String(r[7] || '').trim())
      .map(r => {
        const codigo = String(r[0]).trim().toUpperCase();
        const cantidad = parseFloat(r[3]) || 0, costoUnitario = parseFloat(r[10]) || 0;
        return {
          fecha: String(r[1] || ''), equipo: String(r[7]).trim(), codigo,
          producto: (prod[codigo] || {}).nombre || codigo, tipoProducto: (prod[codigo] || {}).tipo || '',
          cantidad, costoUnitario, costo: Math.round(cantidad * costoUnitario * 100) / 100,
          responsable: r[6] || '', observaciones: r[8] || '',
        };
      });
  })();
  _cambiosDirectosPantalla[sede] = { ms: Date.now(), promesa };
  promesa.catch(() => { if (_cambiosDirectosPantalla[sede]?.promesa === promesa) delete _cambiosDirectosPantalla[sede]; });
  return promesa;
}

/** El texto de un cambio directo en un historial: "Cambio de repuesto sin
 *  orden: Empaque × 2 — se cambió por fuga". */
function _textoCambioDirecto(c) {
  const cant = Number(c.cantidad).toLocaleString('es-CO');
  return `Cambio de ${String(c.tipoProducto).toLowerCase() === 'insumos' ? 'insumo' : 'repuesto'} sin orden: ${c.producto} × ${cant}`
    + (c.observaciones ? ' — ' + c.observaciones : '');
}

function _invalidarStockPantalla() {
  Object.keys(_cambiosDirectosPantalla).forEach(k => delete _cambiosDirectosPantalla[k]);
  Object.keys(_stockPantalla).forEach(k => delete _stockPantalla[k]);
  Object.keys(_comprometidosPantalla).forEach(k => delete _comprometidosPantalla[k]);
}

async function _invAsegurarHoja(spreadsheetId, nombre, cols) {
  // Antes, CUALQUIER error al leer los encabezados (incluyendo un 429 por
  // cuota agotada, o una caída momentánea de red) se trataba igual que "la
  // pestaña todavía no existe", y el código seguía de largo a CREAR la
  // pestaña y SOBRESCRIBIR la fila de encabezados — si la pestaña sí
  // existía con datos reales, esto podía corromper sus encabezados justo
  // en medio de un error transitorio. Solo un 400 (el estado que Sheets
  // devuelve cuando el rango pedido no existe) significa de verdad "la
  // pestaña no existe todavía"; cualquier otro error debe propagarse en
  // vez de tratarse como si la hoja estuviera vacía.
  let existing = [];
  try {
    const r = await _invGet(spreadsheetId, nombre + '!A1:' + numToCol(cols.length - 1) + '1');
    existing = r[0] || [];
  } catch (e) {
    if (e.status !== 400) throw e;
    existing = [];
  }

  if (existing.length === 0) {
    // La pestaña no existe todavía — crearla con todos los encabezados
    const addResp = await fetch(`${SHEETS_API}/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: nombre } } }] })
    });
    if (!addResp.ok) {
      const txt = await addResp.text();
      // Un 400 porque ya existe una hoja con ese nombre (carrera con otra
      // pestaña/usuario) es inofensivo; cualquier otro error (permisos,
      // cuota, red) debe propagarse en vez de seguir de largo a escribir
      // encabezados en una hoja que nunca se creó.
      if (!(addResp.status === 400 && /already exists/i.test(txt))) {
        throw new Error('No se pudo crear la hoja ' + nombre + ' (HTTP ' + addResp.status + ')');
      }
    }
    const colFin = numToCol(cols.length - 1);
    const putResp = await fetch(`${SHEETS_API}/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(nombre + '!A1:' + colFin + '1')}?valueInputOption=RAW`, {
      method: 'PUT', headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [cols] })
    });
    if (!putResp.ok) throw new Error('No se pudieron escribir los encabezados de ' + nombre + ' (HTTP ' + putResp.status + ')');
  } else if (existing.length < cols.length) {
    // La pestaña ya existía, pero le faltan encabezados de columnas
    // agregadas después (ej. cuando el sistema evoluciona) — se completan
    // solo los que faltan, sin tocar los que ya estaban. (Antes se
    // reescribía la fila entera desde A1, encima de los que ya estaban.)
    const colIni = numToCol(existing.length);
    const colFin = numToCol(cols.length - 1);
    const putResp = await fetch(`${SHEETS_API}/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(nombre + '!' + colIni + '1:' + colFin + '1')}?valueInputOption=RAW`, {
      method: 'PUT', headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [cols.slice(existing.length)] })
    });
    if (!putResp.ok) throw new Error('No se pudieron escribir los encabezados de ' + nombre + ' (HTTP ' + putResp.status + ')');
  }
}

/** Calcula el stock actual de TODOS los productos de una sede, leyendo
 *  Productos + Movimientos y sumando/restando en el navegador (mismo
 *  cálculo que antes hacía el Apps Script, ahora hecho aquí). */
/** Agrupa los movimientos por código y arma, para cada uno, sus "lotes"
 *  (cada ingreso es un lote con su propio precio y fecha), consumiendo lo
 *  más antiguo primero (FIFO) según las salidas ya registradas. Devuelve
 *  un Map: código → lista de lotes CON existencia restante, del más
 *  antiguo al más reciente. */
function _agruparLotesFIFO(movimientos) {
  const porCodigo = {};
  movimientos.forEach(row => {
    const codigo = (row[0] || '').toString().trim().toUpperCase();
    if (!codigo) return;
    if (!porCodigo[codigo]) porCodigo[codigo] = [];
    porCodigo[codigo].push({
      fecha: row[1] || '',
      tipo: (row[2] || '').toString().trim().toUpperCase(),
      cantidad: parseFloat(row[3]) || 0,
      precio: Math.max(0, parseFloat(row[10]) || 0), // columna K = Precio Unitario
      tipoDocumento: row[11] || '',   // columna L
      numeroDocumento: row[12] || '', // columna M
    });
  });

  const resultado = new Map();
  Object.entries(porCodigo).forEach(([codigo, movs]) => {
    movs.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
    const lotes = [];
    movs.forEach(m => {
      if (m.tipo === 'INGRESO' || m.tipo === 'AJUSTE_POSITIVO') {
        lotes.push({ fecha: m.fecha, precio: m.precio, cantidadOriginal: m.cantidad, restante: m.cantidad,
          tipoDocumento: m.tipoDocumento, numeroDocumento: m.numeroDocumento });
      } else if (m.tipo === 'SALIDA' || m.tipo === 'AJUSTE_NEGATIVO') {
        let porConsumir = m.cantidad;
        for (const lote of lotes) {
          if (porConsumir <= 0) break;
          const consumido = Math.min(lote.restante, porConsumir);
          lote.restante -= consumido;
          porConsumir -= consumido;
        }
      }
    });
    // Se devuelven TODOS los lotes (incluidos los ya agotados) — quien
    // llame a esta función filtra si solo necesita los que aún tienen
    // existencia (ej. para el autocompletado de Órdenes).
    resultado.set(codigo, lotes);
  });
  return resultado;
}

/** Trae, para CADA producto de la sede, la lista COMPLETA de sus lotes
 *  (incluidos los ya agotados) — a diferencia de obtenerStockInventarioDirecto,
 *  que solo expone los lotes que todavía tienen existencia disponible.
 *  Se usa en la sección "Lotes", pensada para ver el historial completo
 *  de precios y fechas de cada producto. */
async function obtenerTodosLosLotesInventario(sede) {
  const spreadsheetId = _invSpreadsheetId(sede);
  const [productos, movimientos] = await Promise.all([
    _invGetPestana(spreadsheetId, 'Productos!A2:J100000'),
    _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000'),
  ]);
  const lotesPorCodigo = _agruparLotesFIFO(movimientos);
  const items = productos.filter(row => row[0] && row[1]).map(row => {
    const codigo = row[0].toString().trim();
    const lotes  = (lotesPorCodigo.get(codigo.toUpperCase()) || []).sort((a,b) => new Date(a.fecha) - new Date(b.fecha));
    return { codigo, nombre: row[1] || '', unidad: row[2] || 'Unidades', tipo: 'producto', lotes };
  });
  // Los servicios no tienen cantidad ni consumo FIFO — cada registro es
  // simplemente un precio vigente desde su fecha, con su proveedor. Se
  // muestran en la misma sección de "Lotes" porque, igual que un lote de
  // producto, representan el historial de precios de un mismo código.
  const servicios = await obtenerServiciosInventarioDirecto(sede);
  const itemsServicios = servicios.map(s => ({
    codigo: s.codigo, nombre: s.nombre, unidad: 'servicio', tipo: 'servicio',
    lotes: s.historial.map(h => ({ fecha: h.fecha, precio: h.precioUnitario, proveedor: h.proveedor, descripcion: h.descripcion })),
  }));
  return items.concat(itemsServicios).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

async function obtenerStockInventarioDirecto(sede) {
  const spreadsheetId = _invSpreadsheetId(sede);
  const [productos, movimientos] = await Promise.all([
    _invGetPestana(spreadsheetId, 'Productos!A2:J100000'),
    _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000'),
  ]);

  const lotesPorCodigo = _agruparLotesFIFO(movimientos);

  const stock = productos.filter(row => row[0] && row[1]).map(row => {
    const codigo = row[0].toString().trim();
    const lotes  = (lotesPorCodigo.get(codigo.toUpperCase()) || []).filter(l => l.restante > 0.0001);
    const cantidad   = Math.round(lotes.reduce((s, l) => s + l.restante, 0) * 100) / 100;
    const valorTotal = Math.round(lotes.reduce((s, l) => s + l.restante * l.precio, 0) * 100) / 100;
    // El "precio unitario" que se muestra es el del lote más antiguo con existencia —
    // es el precio que se va a usar la próxima vez que se consuma este producto.
    const precio = lotes.length ? lotes[0].precio : 0;
    const facturacion = (lotes.length && lotes[0].tipoDocumento)
      ? `${lotes[0].tipoDocumento}${lotes[0].numeroDocumento ? ' Nº ' + lotes[0].numeroDocumento : ''}`
      : '';
    return {
      codigo, nombre: row[1] || '', unidad: row[2] || 'Unidades', grupo: row[3] || 'General',
      stockMin: Math.max(0, parseInt(row[4]) || 0), cantidad, precioUnitario: precio,
      tipo: row[7] || '', ubicacion: row[8] || '', proveedor: row[9] || '', facturacion, valorTotal, lotes,
    };
  });
  return stock.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

async function registrarProductoInventarioDirecto(sede, producto) {
  const spreadsheetId = _invSpreadsheetId(sede);
  await _invAsegurarHoja(spreadsheetId, 'Productos', INV_PRODUCTOS_COLS);

  const codigo = (producto.codigo || '').toString().trim().toUpperCase();
  const nombre = (producto.nombre || '').toString().trim().toUpperCase();
  if (!codigo || !nombre) throw new Error('Código y nombre son obligatorios');

  const existentes = await _invGetPestana(spreadsheetId, 'Productos!A2:A100000');
  if (existentes.some(r => (r[0] || '').toString().trim().toUpperCase() === codigo)) {
    throw new Error('Ya existe un producto con este código');
  }

  const fila = [
    codigo, nombre, producto.unidad || 'Unidades', producto.grupo || 'General',
    Math.max(0, parseInt(producto.stockMin) || 0),
    new Date().toISOString(),
    Math.max(0, parseFloat(producto.precioUnitario) || 0),
    ['Insumos','Repuestos','Seguridad','Herramienta'].includes(producto.tipo) ? producto.tipo : '',
    producto.ubicacion || '',
    producto.proveedor || '',
  ];
  await _invAppend(spreadsheetId, 'Productos', [fila]);
}
