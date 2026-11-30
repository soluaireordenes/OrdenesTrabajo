#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════════════
// HUELLAS DE LOS ARCHIVOS DE LA APP (auditoría R-02)
//
// index.html pide css/app.css y los js/*.js con ?v=<huella>: los primeros 10
// caracteres del SHA-256 del archivo. Así:
//   • si un archivo no cambió, su dirección tampoco, y el navegador y el
//     service worker siguen usando la copia que ya tienen: una versión nueva
//     solo baja los archivos que cambiaron;
//   • nunca se mezcla un index.html nuevo con un js viejo guardado (el js
//     nuevo tiene otra dirección).
// También escribe esos archivos, con su huella, en la lista APP_SHELL de
// sw.js (entre <archivos-de-la-app> y </archivos-de-la-app>), para que la
// app abra sin señal.
//
// Cómo usarlo, después de cambiar cualquier archivo de css/ o js/:
//   node scripts-despliegue/sellar-versiones.js            (actualiza)
//   node scripts-despliegue/sellar-versiones.js --revisar  (solo revisa)
// La revisión también corre en pruebas/sintaxis.js: si falta sellar, no se
// publica.
// ══════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RAIZ = path.resolve(__dirname, '..');
const REF = /(<(?:script|link)\b[^>]*?\s(?:src|href)=")((?:js|css)\/[\w.-]+\.(?:js|css))(?:\?v=[0-9a-f]*)?(")/g;
const INI_SW = '// <archivos-de-la-app>';
const FIN_SW = '// </archivos-de-la-app>';

const huella = archivo => crypto.createHash('sha256').update(fs.readFileSync(path.join(RAIZ, archivo))).digest('hex').slice(0, 10);

/** Lo que deberían decir index.html y sw.js con las huellas de hoy. */
function sellar(htmlTexto, swTexto) {
  const urls = [];
  const html = htmlTexto.replace(REF, (_, antes, archivo, despues) => {
    if (!fs.existsSync(path.join(RAIZ, archivo))) throw new Error(`index.html pide ${archivo}, que no existe`);
    const url = `${archivo}?v=${huella(archivo)}`;
    urls.push(url);
    return antes + url + despues;
  });
  const ini = swTexto.indexOf(INI_SW), fin = swTexto.indexOf(FIN_SW);
  if (ini < 0 || fin < ini) throw new Error(`sw.js no tiene las marcas ${INI_SW} … ${FIN_SW}`);
  const sangria = swTexto.slice(swTexto.lastIndexOf('\n', ini) + 1, ini);
  const sw = swTexto.slice(0, ini) + INI_SW + '\n'
    + urls.map(u => `${sangria}'./${u}',\n`).join('')
    + sangria + swTexto.slice(fin);
  return { html, sw, urls };
}

/** Lista de lo que falta sellar (vacía si todo está al día). */
function revisar() {
  const rutaHtml = path.join(RAIZ, 'index.html'), rutaSw = path.join(RAIZ, 'sw.js');
  const html = fs.readFileSync(rutaHtml, 'utf8'), sw = fs.readFileSync(rutaSw, 'utf8');
  const s = sellar(html, sw);
  const faltan = [];
  if (s.html !== html) faltan.push('index.html');
  if (s.sw !== sw) faltan.push('sw.js');
  return { faltan, urls: s.urls };
}

if (require.main === module) {
  const soloRevisar = process.argv.includes('--revisar');
  const rutaHtml = path.join(RAIZ, 'index.html'), rutaSw = path.join(RAIZ, 'sw.js');
  if (soloRevisar) {
    const { faltan, urls } = revisar();
    if (faltan.length) {
      console.log(`Huellas desactualizadas en ${faltan.join(' y ')}. Corre: node scripts-despliegue/sellar-versiones.js`);
      process.exit(1);
    }
    console.log(`Huellas al día (${urls.length} archivos).`);
  } else {
    const s = sellar(fs.readFileSync(rutaHtml, 'utf8'), fs.readFileSync(rutaSw, 'utf8'));
    fs.writeFileSync(rutaHtml, s.html);
    fs.writeFileSync(rutaSw, s.sw);
    console.log(`Listo: ${s.urls.length} archivos con su huella en index.html y sw.js.`);
  }
}

module.exports = { sellar, revisar };
