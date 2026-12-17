// Lector de Excel y CSV.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   LECTOR DE EXCEL (.xlsx) Y CSV
   Para cargar listas desde un archivo sin depender de una librería de
   internet: la app se usa en planta, muchas veces sin señal. Un .xlsx es un
   .zip con XML adentro: se abre el zip, cada parte se descomprime con
   DecompressionStream y se leen las celdas. Las celdas con formato de fecha
   salen como 'YYYY-MM-DD'. El .xls de Excel 97-2003 no se puede leer así:
   se pide guardarlo como .xlsx o CSV.
══════════════════════════════════════════════ */
const ARCHIVO_TABLA_MAX_MB = 15;

/** Las hojas de un archivo .xlsx o .csv: [{ nombre, filas, numeros }], con
 *  cada fila como lista de textos y su número de fila en el archivo. Las
 *  filas vacías no vienen. */
async function _leerHojasDeArchivo(file) {
  if (file.size > ARCHIVO_TABLA_MAX_MB * 1024 * 1024) throw new Error(`El archivo pesa más de ${ARCHIVO_TABLA_MAX_MB} MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4B) return _leerXlsx(bytes);
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) {
    throw new Error('Ese archivo es de Excel 97-2003 (.xls). Ábrelo en Excel y guárdalo como "Libro de Excel (.xlsx)" o como CSV.');
  }
  // CSV: Excel lo guarda en UTF-8 ("CSV UTF-8") o en la codificación de Windows.
  let texto;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (_) { texto = new TextDecoder('windows-1252').decode(bytes); }
  return [_soloFilasConDatos(file.name || '', _leerCsv(texto))];
}

function _soloFilasConDatos(nombre, filas) {
  const out = { nombre, filas: [], numeros: [] };
  filas.forEach((f, i) => {
    if (!f || !f.some(c => String(c ?? '').trim())) return;
    out.filas.push(Array.from(f, c => String(c ?? '').trim()));
    out.numeros.push(i + 1);
  });
  return out;
}

/** Texto CSV → filas. El separador (punto y coma, coma o tabulador) se toma
 *  de la primera línea; respeta las comillas. */
function _leerCsv(texto) {
  texto = String(texto || '').replace(/^\uFEFF/, '');
  const primera = texto.split(/\r?\n/, 1)[0] || '';
  const sep = [';', ',', '\t'].map(s => [s, primera.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; }
      else comillas = false;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

/** Abre un .zip: devuelve leer(ruta) → texto de esa parte (o null). */
function _abrirZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // El fin del directorio central se busca desde el final (puede llevar un comentario).
  let fin = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('No se pudo abrir el archivo: no parece un Excel (.xlsx).');
  const dec = new TextDecoder();
  const entradas = {};
  let p = dv.getUint32(fin + 16, true);
  for (let n = dv.getUint16(fin + 10, true); n > 0 && p + 46 <= bytes.length && dv.getUint32(p, true) === 0x02014b50; n--) {
    const largoNombre = dv.getUint16(p + 28, true);
    const nombre = dec.decode(bytes.subarray(p + 46, p + 46 + largoNombre));
    entradas[nombre.toLowerCase()] = { metodo: dv.getUint16(p + 10, true), tam: dv.getUint32(p + 20, true), local: dv.getUint32(p + 42, true) };
    p += 46 + largoNombre + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return async ruta => {
    const e = entradas[String(ruta).replace(/^\//, '').toLowerCase()];
    if (!e) return null;
    const inicio = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
    const datos = bytes.subarray(inicio, inicio + e.tam);
    if (e.metodo === 0) return dec.decode(datos);
    if (e.metodo !== 8) throw new Error('El archivo usa una compresión que la app no lee. Guárdalo de nuevo desde Excel.');
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede abrir archivos de Excel. Actualízalo o guarda el archivo como CSV.');
    return new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

/** Un número de fecha de Excel (días desde 1900, o 1904 en libros de Mac
 *  antiguos) → 'YYYY-MM-DD'. */
function _fechaDeSerialExcel(n, es1904) {
  if (!isFinite(n)) return '';
  const d = new Date((es1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + Math.round(n * 86400000));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

async function _leerXlsx(bytes) {
  const leer = _abrirZip(bytes);
  const xml = async ruta => { const t = await leer(ruta); return t == null ? null : new DOMParser().parseFromString(t, 'application/xml'); };
  const todos = (nodo, nombre) => nodo ? [...nodo.getElementsByTagNameNS('*', nombre)] : [];
  const hijos = (nodo, nombre) => [...nodo.children].filter(x => x.localName === nombre);
  const libro = await xml('xl/workbook.xml');
  if (!libro) throw new Error('No se pudo abrir el archivo: no parece un Excel (.xlsx).');
  const es1904 = todos(libro, 'workbookPr').some(w => ['1', 'true'].includes(w.getAttribute('date1904')));
  const rels = {};
  todos(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').forEach(r => { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
  // Textos compartidos (sin la guía fonética <rPh> que agrega Excel en japonés).
  const textos = todos(await xml('xl/sharedStrings.xml'), 'si').map(si =>
    todos(si, 't').filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent).join(''));
  // Qué estilos de celda son fechas: los formatos de fecha que trae Excel y
  // los propios del libro que llevan día o año.
  const estilos = await xml('xl/styles.xml');
  const formatos = {};
  todos(estilos, 'numFmt').forEach(f => { formatos[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
  const xfs = todos(estilos, 'cellXfs').slice(0, 1).flatMap(c => hijos(c, 'xf')).map(x => x.getAttribute('numFmtId') || '0');
  const esFecha = id => {
    const n = Number(id);
    if ((n >= 14 && n <= 22) || (n >= 27 && n <= 36) || (n >= 45 && n <= 47) || (n >= 50 && n <= 58)) return true;
    return /[dy]/i.test(String(formatos[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  };
  const hojas = [];
  for (const s of todos(libro, 'sheet')) {
    const rid = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id');
    const destino = rels[rid];
    if (!destino) continue;
    const doc = await xml(destino.startsWith('/') ? destino : 'xl/' + destino.replace(/^\.\//, ''));
    if (!doc) continue;
    const filas = [];
    todos(doc, 'row').forEach((row, i) => {
      const fila = [];
      let col = 0;
      hijos(row, 'c').forEach(c => {
        const ref = c.getAttribute('r');
        if (ref) col = _columnaDeReferencia(ref);
        const tipo = c.getAttribute('t');
        const v = hijos(c, 'v')[0]?.textContent ?? '';
        let valor = v;
        if (tipo === 's') valor = textos[Number(v)] ?? '';
        else if (tipo === 'inlineStr') valor = todos(c, 't').map(t => t.textContent).join('');
        else if (tipo === 'b') valor = v === '1' ? 'VERDADERO' : 'FALSO';
        else if (tipo === 'd') valor = v.slice(0, 10);
        else if (!tipo && v !== '' && esFecha(xfs[Number(c.getAttribute('s') || 0)])) valor = _fechaDeSerialExcel(Number(v), es1904);
        fila[col++] = valor;
      });
      filas.push([Number(row.getAttribute('r')) || i + 1, fila]);
    });
    const hoja = { nombre: s.getAttribute('name') || '', filas: [], numeros: [] };
    filas.forEach(([n, f]) => {
      const limpia = Array.from(f, c => String(c ?? '').trim());
      if (!limpia.some(Boolean)) return;
      hoja.filas.push(limpia); hoja.numeros.push(n);
    });
    hojas.push(hoja);
  }
  return hojas;
}

/** "AB12" → 27 (columna base cero). */
function _columnaDeReferencia(ref) {
  return (String(ref).match(/^[A-Za-z]+/)?.[0] || 'A').toUpperCase().split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

/** Una fecha escrita en un archivo → 'YYYY-MM-DD' ('' si no se reconoce).
 *  Entiende 2024-03-15, 15/03/2024 (día primero, como en Colombia; si el
 *  segundo número pasa de 12 es mes primero), 15-mar-2024, "15 de marzo de
 *  2024", "Marzo 15/2024" y el número de fecha de Excel. */
const _MESES_TEXTO = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
function _fechaDeTexto(valor) {
  const s = _normBuscar(String(valor || '').trim());
  if (!s) return '';
  let a, m, d, r;
  if ((r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [a, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) {
    [d, m, a] = [+r[1], +r[2], +r[3]];
    if (m > 12 && d <= 12) [d, m] = [m, d];
  } else if ((r = s.match(/^(\d{1,2})[\s\-/.]*(?:de\s+)?([a-z]{3,})\.?[\s\-/.]*(?:de\s+|del\s+)?(\d{2,4})\b/))) {
    [d, m, a] = [+r[1], _MESES_TEXTO[r[2].slice(0, 3)], +r[3]];
  } else if ((r = s.match(/^([a-z]{3,})\.?\s*(\d{1,2})(?:\s*[-/.,]\s*|\s+(?:de\s+|del\s+)?)(\d{2,4})\b/)) && _MESES_TEXTO[r[1].slice(0, 3)]) {
    // El mes primero, como en los historiales: "Mayo 27/2024", "Enero 03 / 2025".
    [d, m, a] = [+r[2], _MESES_TEXTO[r[1].slice(0, 3)], +r[3]];
  } else if (/^\d{5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 80000) return _fechaDeSerialExcel(+s, false);
  else return '';
  if (a < 100) a += a < 70 ? 2000 : 1900;
  const f = new Date(Date.UTC(a, (m || 0) - 1, d));
  if (!m || f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return '';
  return a + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
