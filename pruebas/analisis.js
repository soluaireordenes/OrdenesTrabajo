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

const globalesApp = { ...globals.browser, Chart: 'readonly', jsVectorMap: 'readonly' };
const app = analizar('app', codigo, globalesApp);
const sw = analizar('sw.js', fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'), globals.serviceworker);
const mensajes = [...app.mensajes.map(ubicar), ...sw.mensajes];

// Los on…="…" del HTML y de las plantillas de js/: cada función que llaman
// tiene que existir como global de la app o del navegador.
const declaradas = new Set(app.fuente.scopeManager.globalScope.variables.map(v => v.name));
for (const m of codigo.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) declaradas.add(m[1]);
const PALABRAS = new Set(['if', 'for', 'while', 'switch', 'return', 'function', 'typeof', 'new', 'await', 'catch']);
for (const archivo of ['index.html', ...archivosJs]) {
  const texto = archivo === 'index.html' ? html : fs.readFileSync(path.join(raiz, archivo), 'utf8');
  const lineas = texto.split('\n');
  for (const m of texto.matchAll(/\son[a-z]+\s*=\s*(["'])([\s\S]*?)\1/g)) {
    const linea = texto.slice(0, m.index).split('\n').length;
    // Los on…="fn()" que aparecen dentro de un comentario no son código.
    if (/^\s*(\*|\/\/|\/\*)/.test(lineas[linea - 1])) continue;
    // Fuera lo que no es código del manejador: las partes ${…} de la plantilla
    // (las revisa ESLint con el resto del script) y los textos entre comillas,
    // como 'var(--brand-light)'.
    let manejador = m[2];
    while (/\$\{[^{}]*\}/.test(manejador)) manejador = manejador.replace(/\$\{[^{}]*\}/g, 'x');
    manejador = manejador.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|&#39;[\s\S]*?&#39;|&quot;[\s\S]*?&quot;/g, "''");
    for (const [, nombre] of manejador.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (PALABRAS.has(nombre) || declaradas.has(nombre) || nombre in globalesApp) continue;
      mensajes.push({ archivo, line: linea, severity: 2, ruleId: 'manejador', message: `"${nombre}()" no existe (lo llama un on…="…")` });
    }
  }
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
