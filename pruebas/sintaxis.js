// ══════════════════════════════════════════════════════════════════════
// REVISIÓN DE SINTAXIS — el código de la app (los archivos de js/ que carga
// index.html y los <script> cortos que quedan dentro de index.html) y el
// service worker, y las llaves de los archivos de css/. También revisa que
// las huellas (?v=…) de css/ y js/ estén al día (ver
// scripts-despliegue/sellar-versiones.js). Es la misma revisión
// que hace el flujo "Validar sintaxis", en un archivo para poder correrla
// igual en GitHub y en el computador.
//
// Cómo correrla:  node pruebas/sintaxis.js
// ══════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');

const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const enLinea = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m, i) => ['index.html (script ' + i + ')', m[1]]);
const archivos = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map(m => m[1]);
if (!archivos.length) { console.log('index.html no carga ningún archivo de js/.'); process.exit(1); }

let hayError = false;
const revisar = (nombre, codigo) => {
  try { new Function(codigo); console.log(nombre + ': OK'); }
  catch (e) { console.log(nombre + ': ERROR - ' + e.message); hayError = true; }
};
enLinea.forEach(([nombre, codigo]) => revisar(nombre, codigo));
for (const a of archivos) {
  if (!fs.existsSync(path.join(raiz, a))) { console.log(a + ': ERROR - index.html lo pide y no existe'); hayError = true; continue; }
  revisar(a, fs.readFileSync(path.join(raiz, a), 'utf8'));
}
// Un archivo de js/ que index.html no carga es código que no corre.
for (const a of fs.readdirSync(path.join(raiz, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f)) {
  if (!archivos.includes(a)) { console.log(a + ': ERROR - existe pero index.html no lo carga'); hayError = true; }
}
revisar('sw.js', fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'));

// Las llaves del CSS: una "}" de más hace que el navegador bote, sin avisar,
// la regla que sigue; una "{" sin cerrar se traga todo lo de abajo.
for (const a of fs.readdirSync(path.join(raiz, 'css')).filter(f => f.endsWith('.css')).map(f => 'css/' + f)) {
  const lineas = fs.readFileSync(path.join(raiz, a), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '))
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, c => ' '.repeat(c.length)).split('\n');
  const abiertas = []; let problema = '';
  lineas.forEach((l, i) => { for (const ch of l) {
    if (ch === '{') abiertas.push(i + 1);
    else if (ch === '}' && !abiertas.pop() && !problema) problema = `"}" de más en la línea ${i + 1}`;
  } });
  if (!problema && abiertas.length) problema = `"{" sin cerrar en la línea ${abiertas.pop()}`;
  if (problema) { console.log(a + ': ERROR - ' + problema); hayError = true; } else console.log(a + ': OK');
}

try {
  const { faltan, urls } = require('../scripts-despliegue/sellar-versiones.js').revisar();
  if (faltan.length) {
    console.log(`Huellas: ERROR - desactualizadas en ${faltan.join(' y ')}. Corre: node scripts-despliegue/sellar-versiones.js`);
    hayError = true;
  } else console.log(`Huellas: OK (${urls.length} archivos)`);
} catch (e) { console.log('Huellas: ERROR - ' + e.message); hayError = true; }
process.exit(hayError ? 1 : 0);
