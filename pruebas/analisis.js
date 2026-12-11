// ══════════════════════════════════════════════════════════════════════
// ANÁLISIS DEL CÓDIGO — un paso más que la revisión de sintaxis. Busca en
// el código de la app (los archivos de js/, en el orden en que los carga
// index.html, más los <script> cortos de index.html) y en sw.js:
//   • nombres que no existen (una función mal escrita no da error al abrir
//     la app, solo cuando alguien toca ese botón),
//   • declaraciones y claves repetidas, casos de switch duplicados, código
//     que nunca se ejecuta y comparaciones que nunca pueden cumplirse;
// y en los onclick="…" (y demás on…) del HTML y de las plantillas, que
// ESLint no ve, que cada función llamada exista. Las variables locales sin
// usar salen como aviso: no detienen la publicación.
//
// Cómo correrlo (instala ESLint solo para esto, sin package.json):
//   npm install --no-save eslint@10.12.0 globals@17.12.0
//   node pruebas/analisis.js
// Con ESLint instalado en otra parte:
//   ESLINT_MODULE=/ruta/eslint GLOBALS_MODULE=/ruta/globals node pruebas/analisis.js
// ══════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const { Linter } = require(process.env.ESLINT_MODULE || 'eslint');
const globals = require(process.env.GLOBALS_MODULE || 'globals');

const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');

// Todo el código propio en un solo texto, como lo ve el navegador: lo que
// declara un archivo se ve en los siguientes. Primero los <script> cortos de
// index.html (corren mientras se lee la página) y después los archivos de
// js/, en el orden de index.html (llevan defer: corren al final, en orden).
// "origen" dice de qué archivo y línea viene cada línea del texto.
const partes = [];
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  partes.push({ archivo: 'index.html', linea: html.slice(0, m.index).split('\n').length, texto: m[1] });
}
const archivosJs = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map(m => m[1]);
for (const a of archivosJs) partes.push({ archivo: a, linea: 1, texto: fs.readFileSync(path.join(raiz, a), 'utf8') });
let codigo = '';
const origen = [null]; // origen[línea del texto] = [archivo, línea en ese archivo]
for (const p of partes) {
  p.texto.split('\n').forEach((_, i) => origen.push([p.archivo, p.linea + i]));
  codigo += p.texto + '\n;\n';
  origen.push([p.archivo, 0]);
}
const ubicar = m => (origen[m.line] ? { ...m, archivo: origen[m.line][0], line: origen[m.line][1] } : m);

const ERRORES = {
  'no-undef': 'error', 'no-redeclare': 'error', 'no-dupe-keys': 'error', 'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error', 'no-unreachable': 'error', 'no-self-assign': 'error', 'no-self-compare': 'error',
  'no-cond-assign': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-negation': 'error', 'use-isnan': 'error',
  'valid-typeof': 'error', 'no-func-assign': 'error', 'no-const-assign': 'error', 'no-sparse-arrays': 'error',
  'no-constant-binary-expression': 'error', 'no-loss-of-precision': 'error', 'no-empty-pattern': 'error',
  'no-async-promise-executor': 'error', 'getter-return': 'error', 'no-setter-return': 'error',
  // Un catch (o cualquier bloque) vacío esconde una falla: o se maneja, o un
  // comentario dice por qué se ignora (auditoría M-04).
  'no-empty': ['error', { allowEmptyCatch: false }],
  // Funciones de tamaño manejable (auditoría M-03): más de 40 caminos o de
  // 150 líneas de código se dividen (leer datos, calcular, dibujar).
  complexity: ['error', 40],
  'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
  // html`…` es la plantilla que escapa sola (auditoría M-06): una variable
  // local con ese nombre la taparía dentro de su función.
  'no-restricted-syntax': ['error',
    { selector: 'VariableDeclarator[id.name="html"]', message: 'No llames "html" a una variable: tapa la plantilla html`…` (usa htmlTexto u otro nombre).' },
    { selector: ':function > Identifier.params[name="html"]', message: 'No llames "html" a un parámetro: tapa la plantilla html`…`.' }],
};
const AVISOS = { 'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }] };

function analizar(nombre, texto, globales) {
  const linter = new Linter({ configType: 'flat' });
  const mensajes = linter.verify(texto, [{
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: globales },
    rules: { ...ERRORES, ...AVISOS },
  }], { filename: nombre + '.js' });
  return { mensajes: mensajes.map(m => ({ ...m, archivo: nombre })), fuente: linter.getSourceCode() };
}

const globalesApp = { ...globals.browser, Chart: 'readonly', jsVectorMap: 'readonly', html2pdf: 'readonly' };
const app = analizar('app', codigo, globalesApp);
const sw = analizar('sw.js', fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'), globals.serviceworker);
const mensajes = [...app.mensajes.map(ubicar), ...sw.mensajes];

// Manejadores de eventos (auditoría S-03). Nada de on…="código" en el HTML
// ni en las plantillas de js/: la CSP lo bloquea. Se usa data-on…="…", que
// lee js/manejadores.js con su propio lector. Aquí se lee cada uno con ese
// mismo lector (si no lo entiende, el botón no haría nada) y cada función
// que llama tiene que ser una función de la app declarada con "function"
// (o puesta en window.…): las const no se ven desde window.
const globales = app.fuente.scopeManager.globalScope.variables;
const funcionesApp = new Set(globales.filter(v => v.defs.some(d => d.type === 'FunctionName')).map(v => v.name));
for (const m of codigo.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) funcionesApp.add(m[1]);
const vm = require('vm');
const ctxLector = { document: { addEventListener() {} }, window: {}, Element: class {} };
vm.createContext(ctxLector);
vm.runInContext(fs.readFileSync(path.join(raiz, 'js/manejadores.js'), 'utf8'), ctxLector);
const leerManejador = vm.runInContext('_leerManejador', ctxLector);
const EVENTOS_MANEJADOR = vm.runInContext('MANEJADOR_EVENTOS', ctxLector);
const decodificar = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
/** El manejador con valores de muestra donde la plantilla pone ${…}: dentro
 *  de comillas un texto, suelto un número, o un texto si es _jsArg/html.arg. */
function muestraManejador(codigo) {
  if (/^\$\{[^{}]*\}$/.test(codigo.trim())) return null; // el manejador entero viene de una variable
  let s = codigo.replace(/(\\?')\s*\+[^+]*\+\s*\1/g, '$1x$1').replace(/\\'/g, "'").replace(/\\"/g, '"');
  let salida = '', q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '$' && s[i + 1] === '{') {
      let prof = 0, j = i;
      for (; j < s.length; j++) { if (s[j] === '{') prof++; else if (s[j] === '}' && --prof === 0) break; }
      const dentro = s.slice(i + 2, j);
      // ${cond ? 'a()' : 'b()'}: se revisan las dos opciones.
      const opciones = /\?\s*(['"])([\s\S]*?)\1\s*:\s*(['"])([\s\S]*?)\3\s*$/.exec(dentro);
      if (!q && opciones) return [opciones[2], opciones[4]].map(o => salida + o + s.slice(j + 1)).map(decodificar);
      salida += q ? 'x' : (/_jsArg|html\.arg|JSON\.stringify/.test(dentro) ? '"x"' : '0');
      i = j; continue;
    }
    if (q) { if (c === '\\') { salida += c + s[i + 1]; i++; continue; } if (c === q) q = null; }
    else if (c === '"' || c === "'") q = c;
    salida += c;
  }
  return [decodificar(salida)];
}
function llamadas(lista, salida = []) {
  const ver = n => {
    if (!n || typeof n !== 'object') return;
    if (n.t === 'llamada') salida.push(n.nombre);
    for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(ver); else if (v && typeof v === 'object') ver(v);
  };
  lista.forEach(ver);
  return salida;
}
for (const archivo of ['index.html', ...archivosJs]) {
  const texto = archivo === 'index.html' ? html : fs.readFileSync(path.join(raiz, archivo), 'utf8');
  const lineas = texto.split('\n');
  const lineaDe = i => texto.slice(0, i).split('\n').length;
  const esComentario = linea => /^\s*(\*|\/\/|\/\*)/.test(lineas[linea - 1]) || (archivo === 'index.html' && /<!--(?:(?!-->)[\s\S])*$/.test(texto.slice(0, texto.split('\n').slice(0, linea - 1).join('\n').length + 1)));
  // Cualquier on…= que no sea parte de otra palabra: después de un espacio,
  // de una comilla o de la ` de una plantilla.
  for (const m of texto.matchAll(/(?<![\w-])(on[a-z]+)\s*=\s*\\?["'`]/g)) {
    const linea = lineaDe(m.index);
    if (esComentario(linea)) continue;
    mensajes.push({ archivo, line: linea, severity: 2, ruleId: 'manejador', message: `${m[1]}="…" es código en línea y la CSP lo bloquea: usa data-${m[1]}="…" (ver js/manejadores.js)` });
  }
  for (const m of texto.matchAll(/(?<![\w-])data-on([a-z]+)\s*=\s*(\\?["'])([\s\S]*?)\2/g)) {
    const linea = lineaDe(m.index);
    if (esComentario(linea)) continue;
    if (!EVENTOS_MANEJADOR.includes(m[1])) {
      mensajes.push({ archivo, line: linea, severity: 2, ruleId: 'manejador', message: `data-on${m[1]}: js/manejadores.js no atiende ese evento (agrégalo a MANEJADOR_EVENTOS)` });
      continue;
    }
    const muestras = muestraManejador(m[3]);
    if (!muestras) continue; // ${variable}: se revisa donde se arma el texto
    for (const muestra of muestras) {
      let lista;
      try { lista = leerManejador(muestra); }
      catch (e) { mensajes.push({ archivo, line: linea, severity: 2, ruleId: 'manejador', message: e.message }); continue; }
      for (const nombre of llamadas(lista)) {
        if (nombre in globals.browser) mensajes.push({ archivo, line: linea, severity: 2, ruleId: 'manejador', message: `"${nombre}()" se llama como algo del navegador: js/manejadores.js no la deja llamar desde un data-on${m[1]} (cámbiale el nombre)` });
        else if (!funcionesApp.has(nombre)) mensajes.push({ archivo, line: linea, severity: 2, ruleId: 'manejador', message: `"${nombre}()" no es una función de la app declarada con function (la llama un data-on${m[1]})` });
      }
    }
  }
}
// La CSP no permite código en línea (auditoría S-03).
const scriptSrc = (html.match(/http-equiv="Content-Security-Policy" content="[^"]*?script-src ([^;"]*)/) || [])[1];
if (!scriptSrc || /'unsafe-inline'|'unsafe-eval'/.test(scriptSrc)) {
  mensajes.push({ archivo: 'index.html', line: 1, severity: 2, ruleId: 'csp', message: `La CSP tiene que tener script-src sin 'unsafe-inline' ni 'unsafe-eval' (hay: ${scriptSrc || 'nada'})` });
}

// Estilos escritos a mano en el HTML fijo de index.html (auditoría V-03):
// los patrones que ya tienen su clase en css/app.css ("Clases de uso
// frecuente") no se vuelven a escribir a mano; se usa la clase.
const css = fs.readFileSync(path.join(raiz, 'css/app.css'), 'utf8');
const clasesFrecuentes = {};
const bloqueClases = (css.match(/Clases de uso frecuente[\s\S]*?\*\/([\s\S]*?)\/\* ──/) || [])[1] || '';
for (const m of bloqueClases.matchAll(/(?:^|,\s*)\.([\w-]+)(?:\s*,[^{]*)?\s*\{([^}]*)\}/gm)) {
  clasesFrecuentes[m[2].replace(/\s+/g, '').replace(/;$/, '')] = m[1];
}
let htmlFijo = html;
htmlFijo = htmlFijo.replace(/<script>[\s\S]*?<\/script>/g, s => s.replace(/[^\n]/g, ' '));
for (const m of htmlFijo.matchAll(/\sstyle="([^"]*)"/g)) {
  const clase = clasesFrecuentes[m[1].replace(/\s+/g, '')];
  if (!clase) continue;
  const linea = htmlFijo.slice(0, m.index).split('\n').length;
  mensajes.push({ archivo: 'index.html', line: linea, severity: 2, ruleId: 'estilo-repetido', message: `style="${m[1]}" ya tiene su clase: usa class="${clase}"` });
}
if (Object.keys(clasesFrecuentes).length < 20) {
  mensajes.push({ archivo: 'css/app.css', line: 1, severity: 2, ruleId: 'estilo-repetido', message: 'No se encontró el bloque "Clases de uso frecuente" del CSS' });
}

const errores = mensajes.filter(m => m.severity === 2 || m.fatal);
const avisos = mensajes.filter(m => !(m.severity === 2 || m.fatal));
const linea = m => `${m.archivo}:${m.line}  ${m.message}${m.ruleId ? ' (' + m.ruleId + ')' : ''}`;
avisos.forEach(m => console.log('AVISO  ' + linea(m)));
errores.forEach(m => console.log('ERROR  ' + linea(m)));
console.log(errores.length
  ? `\nAnálisis: ${errores.length} error(es)${avisos.length ? ' y ' + avisos.length + ' aviso(s)' : ''}.`
  : `Análisis: sin errores${avisos.length ? ' (' + avisos.length + ' aviso(s))' : ''} en index.html, ${archivosJs.length} archivos de js/ y sw.js.`);
process.exit(errores.length ? 1 : 0);
