/* ══════════════════════════════════════════════════════════════════════
   APPS SCRIPT DE AVISOS DE NIVEL DE ACEITE — Sistema SolucionAIRE (Perú)

   Cada 10 minutos revisa las lecturas nuevas de los equipos de O-I Perú
   que anotan el nivel de aceite: compresores (Hanwha y Centac), compresores
   de decorado, de emergencia y bombas de vacío. Si una lectura quedó en
   "Medio bajo" o "Bajo", manda un correo a CORREOS_AVISO con el equipo, el
   nivel, la fecha, quién tomó la lectura y un enlace que abre en la app la
   orden de trabajo de llenado de aceite ya llena (para revisarla y
   guardarla; el enlace es para administradores, como "Nueva orden").

   Cada lectura se avisa una sola vez. Solo se avisan las lecturas
   guardadas después de instalar los avisos y tomadas en los últimos 2 días:
   importar lecturas viejas de SharePoint no llena el correo de avisos.

   ── CÓMO SE INSTALA (una sola vez) ────────────────────────────────────
   1. Con la cuenta dueña de la hoja de Perú (o una que pueda abrirla):
      script.google.com → Nuevo proyecto → pega este archivo completo.
      Ponle de nombre "Avisos de aceite SolucionAIRE".
   2. Configuración del proyecto (engranaje) → Propiedades del script →
        • CORREOS_AVISO  a quién llega el aviso: uno o varios correos
                         separados por coma (obligatoria).
      Toca "Guardar propiedades del script".
   3. Ejecuta probarConfiguracion (menú de arriba → Ejecutar). La primera
      vez Google pide permisos (leer la hoja y mandar correos): acepta. El
      registro dice si falta algo y qué pestañas con nivel de aceite
      encontró.
   4. Ejecuta instalarAvisos: deja la revisión programada cada 10 minutos.
      Desde ese momento avisa las lecturas nuevas.
   Para dejar de avisar: ejecuta quitarAvisos. Para probar el correo sin
   esperar una lectura real: ejecuta enviarCorreoDePrueba.
   ═══════════════════════════════════════════════════════════════════ */

// La hoja de órdenes de O-I Perú (la misma de OPERACIONES.peru en js/sedes.js).
var SEDE_AVISOS = { clave: 'peru', nombre: 'O-I PERU', hoja: '1SqiKOzrqvMSOAdeoF_8QqzSylh2Rccq7oDh-UpHaEhY' };
var URL_APP = 'https://soluaireordenes.github.io/OrdenesTrabajo/';
// Los niveles que avisan (sin tildes ni mayúsculas).
var NIVELES_AVISO = ['medio bajo', 'bajo'];
// Las pestañas de la hoja que traen el nivel de aceite: cualquier columna
// cuyo nombre termine en "NivelAceite" (NivelAceite, KaiNivelAceite…).
var PESTANAS_ACEITE = [
  { nombre: 'ReporteCompresores', equipo: 'Compresor', reporte: 'Reporte de compresores' },
  { nombre: 'LecturasDecorado', equipo: 'Equipo', reporte: 'Lectura de compresor de decorado' },
  { nombre: 'LecturasEmergencia', equipo: 'Equipo', reporte: 'Lectura de compresor de emergencia' },
  { nombre: 'LecturasBombasVacio', equipo: 'Equipo', reporte: 'Lectura de bomba de vacío' }
];
var MINUTOS_REVISION = 10;
var DIAS_LECTURA = 2;     // solo lecturas tomadas en los últimos 2 días
var DIAS_RECUERDO = 15;   // cuánto se recuerda que una lectura ya se avisó

function _propiedadOpcional(nombre) {
  return PropertiesService.getScriptProperties().getProperty(nombre) || '';
}

function _correos() {
  var lista = _propiedadOpcional('CORREOS_AVISO').split(',').map(function (c) { return c.trim(); }).filter(Boolean);
  if (!lista.length) throw new Error('Falta la propiedad "CORREOS_AVISO" en Configuración del proyecto → Propiedades del script.');
  return lista;
}

/** Sin tildes, minúsculas y un solo espacio: "Medio  Bajo" = "medio bajo". */
function _normal(texto) {
  return String(texto == null ? '' : texto).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** ¿Es una fecha de Sheets (y no un texto)? */
function _esFecha(valor) {
  return Object.prototype.toString.call(valor) === '[object Date]' && !isNaN(valor.getTime());
}

/** Una fecha de la hoja (texto AAAA-MM-DD o fecha de Sheets) como AAAA-MM-DD. */
function _fechaIso(valor) {
  if (_esFecha(valor)) return Utilities.formatDate(valor, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(valor || ''));
  return m ? m[1] : '';
}

function _instante(valor) {
  if (_esFecha(valor)) return valor.getTime();
  var t = Date.parse(String(valor || ''));
  return isNaN(t) ? 0 : t;
}

/** Lo que ya se avisó: { codigo: instante }. */
function _avisados() {
  try { return JSON.parse(_propiedadOpcional('AVISADOS') || '{}') || {}; } catch (e) { return {}; }
}

function _guardarAvisados(avisados, ahora) {
  var limite = ahora - DIAS_RECUERDO * 86400000;
  var vigentes = {};
  Object.keys(avisados).forEach(function (k) { if (avisados[k] >= limite) vigentes[k] = avisados[k]; });
  PropertiesService.getScriptProperties().setProperty('AVISADOS', JSON.stringify(vigentes));
}

/** Las lecturas de una pestaña con el nivel de aceite en Medio bajo o Bajo,
 *  guardadas desde `desde` y tomadas en los últimos DIAS_LECTURA días. */
function _lecturasConAceiteBajo(libro, pestana, desde, hoyIso) {
  var hoja = libro.getSheetByName(pestana.nombre);
  if (!hoja) return []; // la pestaña se crea con la primera lectura
  var valores = hoja.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cols = valores[0].map(function (c) { return String(c || '').trim(); });
  var col = function (n) { return cols.indexOf(n); };
  var colsAceite = cols.map(function (c, i) { return /NivelAceite$/.test(c) ? i : -1; }).filter(function (i) { return i >= 0; });
  if (!colsAceite.length) return [];
  var limiteFecha = new Date(new Date(hoyIso + 'T12:00:00Z').getTime() - DIAS_LECTURA * 86400000).toISOString().slice(0, 10);
  var lecturas = [];
  valores.slice(1).forEach(function (fila) {
    var dato = function (n) { var i = col(n); return i < 0 ? '' : fila[i]; };
    if (String(dato('Estado')).trim() === 'Eliminada') return;
    var codigo = String(dato('Codigo') || '').trim();
    if (!codigo) return;
    var nivel = '';
    colsAceite.forEach(function (i) { if (!nivel && NIVELES_AVISO.indexOf(_normal(fila[i])) >= 0) nivel = String(fila[i]).trim(); });
    if (!nivel) return;
    var fecha = _fechaIso(dato('Fecha'));
    if (!fecha || fecha < limiteFecha) return;
    if (_instante(dato('FechaRegistro')) < desde) return;
    var tecnico = String(dato('Tecnico') || '').trim() === 'Otras' ? dato('TecnicoOtro') : dato('Tecnico');
    lecturas.push({
      clave: pestana.nombre + ':' + codigo, codigo: codigo, equipo: String(dato(pestana.equipo) || '').trim(),
      nivel: nivel, fecha: fecha, hora: String(dato('Hora') || '').trim(), tecnico: String(tecnico || dato('RegistradoPor') || '').trim(),
      reporte: pestana.reporte + (dato('Formato') ? ' (' + dato('Formato') + ')' : '')
    });
  });
  return lecturas;
}

/** El enlace que abre en la app la orden de llenado de aceite ya llena. */
function _enlaceOrden(lectura) {
  var p = function (k, v) { return k + '=' + encodeURIComponent(v); };
  return URL_APP + '#/nueva?' + [p('sede', SEDE_AVISOS.clave), p('equipo', lectura.equipo), p('aceite', lectura.nivel),
    p('lectura', lectura.codigo), p('fecha', lectura.fecha)].join('&');
}

function _escapar(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function _fechaLegible(iso) {
  var p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
}

/** Manda el correo de una lectura. */
function _enviarAviso(lectura, correos) {
  var enlace = _enlaceOrden(lectura);
  var asunto = 'Nivel de aceite ' + lectura.nivel + ' — ' + lectura.equipo + ' (' + SEDE_AVISOS.nombre + ')';
  var cuando = _fechaLegible(lectura.fecha) + (lectura.hora ? ' ' + lectura.hora : '');
  var texto = 'El equipo ' + lectura.equipo + ' de ' + SEDE_AVISOS.nombre + ' quedó con el nivel de aceite en "' + lectura.nivel + '".\n\n'
    + 'Lectura: ' + lectura.codigo + ' · ' + cuando + '\n'
    + 'Tomada por: ' + (lectura.tecnico || '—') + '\n'
    + 'Formulario: ' + lectura.reporte + '\n\n'
    + 'Generar la orden de trabajo de llenado de aceite:\n' + enlace + '\n\n'
    + 'Aviso automático del Sistema SolucionAIRE.';
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;max-width:560px">'
    + '<p>El equipo <b>' + _escapar(lectura.equipo) + '</b> de ' + _escapar(SEDE_AVISOS.nombre)
    + ' quedó con el nivel de aceite en <b style="color:' + (_normal(lectura.nivel) === 'bajo' ? '#b91c1c' : '#a15c00') + '">'
    + _escapar(lectura.nivel) + '</b>.</p>'
    + '<table style="border-collapse:collapse;font-size:13px;margin:8px 0 16px">'
    + '<tr><td style="padding:3px 12px 3px 0;color:#6b7280">Lectura</td><td>' + _escapar(lectura.codigo) + ' · ' + _escapar(cuando) + '</td></tr>'
    + '<tr><td style="padding:3px 12px 3px 0;color:#6b7280">Tomada por</td><td>' + _escapar(lectura.tecnico || '—') + '</td></tr>'
    + '<tr><td style="padding:3px 12px 3px 0;color:#6b7280">Formulario</td><td>' + _escapar(lectura.reporte) + '</td></tr>'
    + '</table>'
    + '<p><a href="' + _escapar(enlace) + '" style="display:inline-block;background:#0a5a8a;color:#ffffff;text-decoration:none;'
    + 'padding:10px 18px;border-radius:8px;font-weight:bold">Generar la orden de trabajo de llenado de aceite</a></p>'
    + '<p style="color:#6b7280;font-size:12px">El enlace abre la app con la orden ya llena para revisarla y guardarla '
    + '(hace falta entrar como administrador a ' + _escapar(SEDE_AVISOS.nombre) + ').<br>Aviso automático del Sistema SolucionAIRE.</p></div>';
  MailApp.sendEmail({ to: correos.join(','), subject: asunto, body: texto, htmlBody: html });
}

/** La revisión: la corre el disparador cada 10 minutos; también se puede
 *  correr a mano. Devuelve las lecturas que avisó. */
function revisarNivelesDeAceite() {
  var correos = _correos();
  var desde = parseInt(_propiedadOpcional('AVISAR_DESDE'), 10) || 0;
  if (!desde) throw new Error('Los avisos no están instalados: ejecuta instalarAvisos.');
  var ahora = Date.now();
  var hoyIso = Utilities.formatDate(new Date(ahora), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var libro = SpreadsheetApp.openById(SEDE_AVISOS.hoja);
  var avisados = _avisados();
  var enviados = [];
  PESTANAS_ACEITE.forEach(function (pestana) {
    _lecturasConAceiteBajo(libro, pestana, desde, hoyIso).forEach(function (lectura) {
      if (avisados[lectura.clave]) return;
      _enviarAviso(lectura, correos);
      avisados[lectura.clave] = ahora;
      enviados.push(lectura.equipo + ' ' + lectura.nivel + ' (' + lectura.codigo + ')');
    });
  });
  _guardarAvisados(avisados, ahora);
  console.log(enviados.length ? 'Avisos enviados: ' + enviados.join(', ') + '.' : 'Sin lecturas nuevas con el aceite en Medio bajo o Bajo.');
  return enviados;
}

/** Programa la revisión cada 10 minutos. Si ya estaba, no la duplica. Las
 *  lecturas guardadas antes de instalar no se avisan. */
function instalarAvisos() {
  _correos();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'revisarNivelesDeAceite') ScriptApp.deleteTrigger(t);
  });
  if (!_propiedadOpcional('AVISAR_DESDE')) PropertiesService.getScriptProperties().setProperty('AVISAR_DESDE', String(Date.now()));
  ScriptApp.newTrigger('revisarNivelesDeAceite').timeBased().everyMinutes(MINUTOS_REVISION).create();
  console.log('Listo: cada ' + MINUTOS_REVISION + ' minutos se revisan las lecturas de ' + SEDE_AVISOS.nombre
    + ' y se avisa a ' + _correos().join(', ') + ' si el aceite queda en Medio bajo o Bajo.');
}

/** Deja de avisar (no borra nada de la hoja). */
function quitarAvisos() {
  var quitados = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'revisarNivelesDeAceite') { ScriptApp.deleteTrigger(t); quitados++; }
  });
  console.log(quitados ? 'Listo: ya no se revisa el nivel de aceite.' : 'No había avisos programados.');
}

/** Revisa la configuración sin mandar nada: los correos y la hoja. */
function probarConfiguracion() {
  var correos;
  try { correos = _correos(); } catch (e) { console.log(e.message); return false; }
  var libro;
  try { libro = SpreadsheetApp.openById(SEDE_AVISOS.hoja); }
  catch (e) { console.log('Esta cuenta no puede abrir la hoja de ' + SEDE_AVISOS.nombre + ' (' + SEDE_AVISOS.hoja + '): ' + (e && e.message ? e.message : e)); return false; }
  var conAceite = PESTANAS_ACEITE.filter(function (p) { return libro.getSheetByName(p.nombre); }).map(function (p) { return p.nombre; });
  var programado = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'revisarNivelesDeAceite'; });
  console.log('Todo listo. Avisos a: ' + correos.join(', ') + '. Pestañas con nivel de aceite: '
    + (conAceite.length ? conAceite.join(', ') : 'ninguna todavía (se crean con la primera lectura)') + '.'
    + (programado ? ' La revisión está programada.' : ' Falta programarla: ejecuta instalarAvisos.'));
  return true;
}

/** Manda un correo de muestra (con un equipo de ejemplo) para ver cómo llega. */
function enviarCorreoDePrueba() {
  var hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  _enviarAviso({ codigo: 'PRUEBA', equipo: 'CB3', nivel: 'Medio bajo', fecha: hoy, hora: '', tecnico: 'Correo de prueba',
    reporte: 'Prueba del aviso de nivel de aceite' }, _correos());
  console.log('Correo de prueba enviado a ' + _correos().join(', ') + '.');
}
