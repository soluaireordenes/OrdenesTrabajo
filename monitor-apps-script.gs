/* ══════════════════════════════════════════════════════════════════════
   APPS SCRIPT DE VIGILANCIA — Sistema SolucionAIRE (uno solo)

   Cada 15 minutos revisa que la app y el proxy respondan. Si alguno no
   responde (tres intentos seguidos), manda un correo; mientras siga caído lo
   recuerda cada 3 horas, y avisa cuando vuelve.

   Hace falta porque la revisión de GitHub (.github/workflows/monitor.yml)
   dice "cada 15 minutos", pero GitHub la corre cuando puede: en la práctica,
   cada 3 a 9 horas. Aquella queda como segunda vigilancia.

   No abre ninguna hoja ni guarda datos de la operación.

   ── CÓMO SE INSTALA (una sola vez) ────────────────────────────────────
   1. Con la cuenta que recibirá los avisos: script.google.com → Nuevo
      proyecto → pega este archivo completo. Ponle de nombre
      "Vigilancia SolucionAIRE".
   2. (Opcional) Configuración del proyecto (engranaje) → Propiedades del
      script → CORREOS_MONITOR: a quién avisar, separados por coma. Si no se
      pone, avisa a la cuenta con la que se instala.
   3. Ejecuta probarMonitor (menú de arriba → Ejecutar). La primera vez
      Google pide permisos: acepta. Revisa las dos direcciones y manda un
      correo de prueba.
   4. Ejecuta instalarMonitor: deja la revisión programada cada 15 minutos.
   Para dejar de vigilar: quitarMonitor.
   ═══════════════════════════════════════════════════════════════════ */

var VIGILADOS = [
  { clave: 'app', nombre: 'La app', url: 'https://soluaireordenes.github.io/OrdenesTrabajo/index.html', contiene: 'SolucionAIRE',
    efecto: 'Quien ya la tiene instalada puede abrirla, pero no recibe versiones nuevas; quien entra por primera vez no puede.' },
  { clave: 'proxy', nombre: 'El proxy', url: 'https://solucionaire-proxy.soluaire-ordenes.workers.dev/ping', contiene: '"ok":true',
    efecto: 'Nadie puede iniciar sesión, y las órdenes y los reportes no se guardan en las hojas.' }
];
var FUNCION = 'revisarDisponibilidad';
var MINUTOS_REVISION = 15;
var INTENTOS = 3;
var ESPERA_MS = 20000;       // entre un intento y otro
var HORAS_RECORDATORIO = 3;  // mientras siga caído

function _correosMonitor() {
  return PropertiesService.getScriptProperties().getProperty('CORREOS_MONITOR') || Session.getEffectiveUser().getEmail();
}

/** '' si responde bien; si no, qué pasó en el último intento. */
function _motivoDeFalla(v) {
  var motivo = '';
  for (var i = 0; i < INTENTOS; i++) {
    if (i) Utilities.sleep(ESPERA_MS);
    try {
      var r = UrlFetchApp.fetch(v.url + '?nc=' + Date.now(), { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) motivo = 'respondió con el código ' + r.getResponseCode();
      else if (r.getContentText().indexOf(v.contiene) < 0) motivo = 'respondió algo que no es lo esperado';
      else return '';
    } catch (e) { motivo = 'no respondió (' + (e && e.message ? e.message : e) + ')'; }
  }
  return motivo;
}

function _hora(ms) { return Utilities.formatDate(new Date(ms), 'America/Bogota', 'dd/MM/yyyy HH:mm'); }
function _duracion(ms) {
  var min = Math.max(1, Math.round(ms / 60000)), h = Math.floor(min / 60);
  return h ? h + ' h ' + (min % 60) + ' min' : min + ' min';
}

/** Lo que corre cada 15 minutos. En las propiedades queda desde cuándo está
 *  caído cada uno y cuándo se avisó: así llega un correo por caída y no uno
 *  cada vuelta. Se anota después de mandar el correo: si el correo falla, se
 *  intenta otra vez en la vuelta siguiente. */
function revisarDisponibilidad() {
  var props = PropertiesService.getScriptProperties(), caidos = [];
  VIGILADOS.forEach(function (v) {
    var guardado = props.getProperty('CAIDA_' + v.clave), caida = guardado ? JSON.parse(guardado) : null;
    var motivo = _motivoDeFalla(v), ahora = Date.now();
    if (!motivo) {
      if (caida) {
        MailApp.sendEmail(_correosMonitor(), 'SolucionAIRE: ' + v.nombre.toLowerCase() + ' ya responde',
          v.nombre + ' volvió a responder a las ' + _hora(ahora) + ' (hora de Colombia). Estuvo sin responder unos ' + _duracion(ahora - caida.desde) + '.');
        props.deleteProperty('CAIDA_' + v.clave);
      }
      return;
    }
    caidos.push(v.nombre + ' ' + motivo);
    if (caida && ahora - caida.aviso < HORAS_RECORDATORIO * 3600000) return;
    var desde = caida ? caida.desde : ahora;
    MailApp.sendEmail(_correosMonitor(), 'SolucionAIRE: ' + v.nombre.toLowerCase() + (caida ? ' sigue sin responder' : ' no responde'),
      v.nombre + ' ' + motivo + '.\n\nDesde: ' + _hora(desde) + ' (hora de Colombia)\nDirección: ' + v.url + '\n\n' + v.efecto
      + '\n\nSe revisa cada ' + MINUTOS_REVISION + ' minutos. Llegará otro correo cuando vuelva, o cada ' + HORAS_RECORDATORIO + ' horas mientras siga así.');
    props.setProperty('CAIDA_' + v.clave, JSON.stringify({ desde: desde, aviso: ahora }));
  });
  console.log(caidos.length ? 'Sin responder: ' + caidos.join(' | ') + '.' : 'Todo responde.');
  return caidos;
}

/** Programa la revisión cada 15 minutos. Si ya estaba, no la duplica. */
function instalarMonitor() {
  quitarMonitor();
  ScriptApp.newTrigger(FUNCION).timeBased().everyMinutes(MINUTOS_REVISION).create();
  console.log('Listo: se revisa cada ' + MINUTOS_REVISION + ' minutos y se avisa a ' + _correosMonitor() + '.');
}

function quitarMonitor() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === FUNCION) ScriptApp.deleteTrigger(t);
  });
}

/** Revisa las dos direcciones y manda un correo de prueba, sin programar nada. */
function probarMonitor() {
  var estado = VIGILADOS.map(function (v) { var m = _motivoDeFalla(v); return v.nombre + ': ' + (m || 'responde bien'); }).join('\n');
  MailApp.sendEmail(_correosMonitor(), 'SolucionAIRE: prueba de la vigilancia', 'Así llegarán los avisos.\n\n' + estado);
  var programado = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === FUNCION; });
  console.log(estado + '\nCorreo de prueba enviado a ' + _correosMonitor() + '.'
    + (programado ? ' La revisión está programada.' : ' Falta programarla: ejecuta instalarMonitor.'));
}
