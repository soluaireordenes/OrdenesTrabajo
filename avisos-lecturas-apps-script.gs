/* ══════════════════════════════════════════════════════════════════════
   APPS SCRIPT DE ALERTAS DE LECTURAS — Sistema SolucionAIRE (todas las sedes)

   Las alertas se arman en la app: Configuración → Alertas (qué variable de
   qué pestaña de lecturas, cuándo avisa, de qué equipos y a qué correos).
   Quedan en la pestaña "CfgPublicada" de la hoja de la sede, y solo las
   publica un administrador. Este script, cada 10 minutos, las lee, revisa
   las lecturas nuevas y, si una cumple la condición, manda un correo con el
   equipo, el valor, quién tomó la lectura y un botón que abre en la app la
   orden de trabajo ya llena (para revisarla y guardarla; el enlace es para
   administradores, como "Nueva orden").

   Cada lectura se avisa una sola vez por alerta, y el mismo equipo no se
   vuelve a avisar por la misma alerta antes de las horas que diga la
   alerta. Solo se avisan las lecturas guardadas después de instalar los
   avisos y tomadas en los últimos 2 días (importar lecturas viejas no llena
   el correo).

   ── CÓMO SE INSTALA (una vez por sede) ────────────────────────────────
   1. Con una cuenta que pueda abrir la hoja de la sede:
      script.google.com → Nuevo proyecto → pega este archivo completo.
      Ponle de nombre "Alertas SolucionAIRE — <sede>".
   2. Configuración del proyecto (engranaje) → Propiedades del script →
        • SEDE                 la sede: zipaquira, zipaquira2, soacha,
                               antioquia, mexico o peru (obligatoria).
        • DOMINIOS_PERMITIDOS  (recomendada) los dominios de correo a los
                               que se puede avisar, separados por coma (por
                               ejemplo: solucionaire.com). Un correo de otro
                               dominio que alguien ponga en una alerta no
                               recibe nada.
      Toca "Guardar propiedades del script".
   3. Ejecuta probarConfiguracion (menú de arriba → Ejecutar). La primera
      vez Google pide permisos (leer la hoja y mandar correos): acepta. El
      registro dice si falta algo y qué alertas encontró.
   4. Ejecuta instalarAvisos: deja la revisión programada cada 10 minutos.
   Para dejar de avisar: quitarAvisos. Para ver cómo llega un correo:
   enviarCorreoDePrueba (lo manda a la primera alerta que haya).
   ═══════════════════════════════════════════════════════════════════ */

// Las hojas de órdenes de cada sede (las mismas de OPERACIONES en js/sedes.js).
var SEDES = {
  zipaquira: { nombre: 'O-I ZIPAQUIRA', hoja: '1_gIoYzZIZeURojSemB5vTtSQ1k4vw4_YfN-G6AjtaYU' },
  zipaquira2: { nombre: 'CO O-I ZIPAQUIRA 2', hoja: '1xM4UFaV1fZ5bEYVVNx55UjbPN9CldQ6ObaZl0EGlF8A' },
  soacha: { nombre: 'O-I SOACHA', hoja: '1Dv4veJWQPP2tZkYXRXLPo0MQmu8cR843TBO3D0uChP8' },
  antioquia: { nombre: 'SERVICIOTECNICO-ANTIOQUIA', hoja: '1cqMzlHEBbzKy9d_GDkVTVarvzL0Es2J1_bSXeKpkHYs' },
  mexico: { nombre: 'PAVISA-MEXICO', hoja: '13kf6xZPfdnxDJmCyKJ0q-1z7ijRak7oMNhzemzq2KpI' },
  peru: { nombre: 'O-I PERU', hoja: '1SqiKOzrqvMSOAdeoF_8QqzSylh2Rccq7oDh-UpHaEhY' }
};
var URL_APP = 'https://soluaireordenes.github.io/OrdenesTrabajo/';
var FUNCION = 'revisarAlertas';
var MINUTOS_REVISION = 10;
var DIAS_LECTURA = 2;     // solo lecturas tomadas en los últimos 2 días
var DIAS_RECUERDO = 15;   // cuánto se recuerda que una lectura ya se avisó
var MAX_CORREOS_POR_REVISION = 40; // tope por vuelta, por si algo se sale de control
var CONDICIONES = { menor: 'menor que', mayor: 'mayor que', fuera: 'fuera del rango', igual: 'en' };
var PRIORIDADES = ['Media', 'Alta', 'Urgente', 'Baja'];
var RE_CORREO = /^[^\s@<>,;"'()]+@[^\s@<>,;"'()]+\.[A-Za-z]{2,}$/;

function _propiedad(nombre) {
  return PropertiesService.getScriptProperties().getProperty(nombre) || '';
}

function _sede() {
  var clave = _propiedad('SEDE').trim().toLowerCase();
  if (!clave) throw new Error('Falta la propiedad "SEDE" en Configuración del proyecto → Propiedades del script (zipaquira, zipaquira2, soacha, antioquia, mexico o peru).');
  if (!SEDES.hasOwnProperty(clave)) throw new Error('La propiedad "SEDE" dice "' + clave + '", que no es una sede: usa zipaquira, zipaquira2, soacha, antioquia, mexico o peru.');
  return { clave: clave, nombre: SEDES[clave].nombre, hoja: SEDES[clave].hoja };
}

/** Los dominios a los que se puede avisar (vacío: cualquiera). */
function _dominios() {
  return _propiedad('DOMINIOS_PERMITIDOS').split(',').map(function (d) { return d.trim().toLowerCase().replace(/^@/, ''); }).filter(Boolean);
}

function _correoPermitido(correo, dominios) {
  if (!RE_CORREO.test(correo)) return false;
  if (!dominios.length) return true;
  var dominio = correo.split('@')[1].toLowerCase();
  return dominios.some(function (d) { return dominio === d || dominio.slice(-(d.length + 1)) === '.' + d; });
}

function _texto(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function _numero(v) {
  if (v === '' || v == null) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

/** Una alerta de la hoja, revisada como en la app (_cfgValidarAlerta), o null. */
function _alertaValida(id, datos) {
  if (!datos || typeof datos !== 'object') return null;
  var a = {
    id: id, nombre: _texto(datos.nombre, 60), hoja: String(datos.hoja || ''), col: String(datos.col || ''),
    label: _texto(datos.label, 80), unidad: _texto(datos.unidad, 12), tipoCampo: datos.tipoCampo === 'lista' ? 'lista' : 'numero',
    condicion: CONDICIONES.hasOwnProperty(datos.condicion) ? datos.condicion : '',
    valor: _numero(datos.valor), min: _numero(datos.min), max: _numero(datos.max),
    opciones: (Array.isArray(datos.opciones) ? datos.opciones : []).map(function (o) { return _texto(o, 40); }).filter(Boolean),
    equipos: (Array.isArray(datos.equipos) ? datos.equipos : []).map(function (e) { return _texto(e, 60); }).filter(Boolean),
    correos: (Array.isArray(datos.correos) ? datos.correos : []).map(function (c) { return String(c || '').trim(); }).filter(function (c) { return RE_CORREO.test(c); }).slice(0, 10),
    horas: Math.min(168, Math.max(1, parseInt(datos.horas, 10) || 12)),
    prioridad: PRIORIDADES.indexOf(datos.prioridad) >= 0 ? datos.prioridad : 'Alta'
  };
  if (!a.nombre || !/^[A-Za-z][A-Za-z0-9]{1,60}$/.test(a.hoja) || !/^[A-Za-z][A-Za-z0-9]{0,47}$/.test(a.col) || !a.condicion || !a.correos.length) return null;
  if (a.tipoCampo === 'lista' ? (a.condicion !== 'igual' || !a.opciones.length)
    : (a.condicion === 'igual' || (a.condicion === 'fuera' ? (a.min === null && a.max === null) : a.valor === null))) return null;
  return a;
}

/** Las alertas publicadas y activas de la hoja de la sede. Si una trae un
 *  cambio programado (Desde, DatosProximos, EstadoProximo) cuya fecha ya
 *  llegó, rige ese; si todavía no, rige lo de antes (como en la app). */
function _alertas(libro) {
  var hoja = libro.getSheetByName('CfgPublicada');
  if (!hoja) return [];
  var valores = hoja.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cols = valores[0].map(function (c) { return String(c || '').trim(); });
  var i = function (n) { return cols.indexOf(n); };
  var porId = {};
  valores.slice(1).forEach(function (fila) {
    if (String(fila[i('Tipo')] || '') !== 'alerta') return;
    var dato = function (n) { return i(n) < 0 ? '' : fila[i(n)]; };
    var texto = String(dato('Datos') || ''), estado = String(dato('Estado') || '');
    var desde = String(dato('Desde') || '') ? _instante(dato('Desde')) : 0;
    if (String(dato('DatosProximos') || '').trim() && desde && desde <= Date.now()) {
      texto = String(dato('DatosProximos')); estado = String(dato('EstadoProximo') || '');
    }
    if (estado === 'Archivado') return;
    var id = String(fila[i('Id')] || '').trim();
    if (!/^cfg-[a-z0-9]{6,16}$/.test(id)) return;
    var datos;
    try { datos = JSON.parse(texto); } catch (e) { return; }
    var version = parseInt(fila[i('Version')], 10) || 1;
    var a = _alertaValida(id, datos);
    if (a && (!porId[id] || porId[id].version < version)) { a.version = version; porId[id] = a; }
  });
  return Object.keys(porId).map(function (k) { return porId[k]; });
}

/** ¿El valor cumple la condición? (La misma regla que _cfgAlertaSeCumple en la app.) */
function _seCumple(a, valor) {
  var t = String(valor == null ? '' : valor).trim();
  if (!t) return false;
  if (a.tipoCampo === 'lista') return a.opciones.some(function (o) { return o.toLowerCase() === t.toLowerCase(); });
  var v = parseFloat(t.replace(',', '.'));
  if (!isFinite(v)) return false;
  if (a.condicion === 'menor') return v < a.valor;
  if (a.condicion === 'mayor') return v > a.valor;
  return (a.min !== null && v < a.min) || (a.max !== null && v > a.max);
}

function _textoRango(min, max) {
  if (min !== null && max !== null) return min + ' a ' + max;
  if (max !== null) return 'hasta ' + max;
  return 'desde ' + min;
}

function _textoCondicion(a) {
  var u = a.unidad ? ' ' + a.unidad : '';
  if (a.condicion === 'igual') return 'quedó en ' + a.opciones.join(' o ');
  if (a.condicion === 'fuera') return 'fuera de lo normal (' + _textoRango(a.min, a.max) + u + ')';
  return CONDICIONES[a.condicion] + ' ' + a.valor + u;
}

function _esFecha(valor) {
  return Object.prototype.toString.call(valor) === '[object Date]' && !isNaN(valor.getTime());
}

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

function _memoria(nombre) {
  try { return JSON.parse(_propiedad(nombre) || '{}') || {}; } catch (e) { return {}; }
}

function _guardarMemoria(nombre, mapa, ahora, dias) {
  var limite = ahora - dias * 86400000;
  var vigentes = {};
  Object.keys(mapa).forEach(function (k) { if (mapa[k] >= limite) vigentes[k] = mapa[k]; });
  PropertiesService.getScriptProperties().setProperty(nombre, JSON.stringify(vigentes));
}

/** Las lecturas de la pestaña de una alerta que la cumplen. */
function _lecturasQueCumplen(libro, a, desde, hoyIso) {
  var hoja = libro.getSheetByName(a.hoja);
  if (!hoja) return [];
  var valores = hoja.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cols = valores[0].map(function (c) { return String(c || '').trim(); });
  var col = function (n) { return cols.indexOf(n); };
  if (col(a.col) < 0) return [];
  var limiteFecha = new Date(new Date(hoyIso + 'T12:00:00Z').getTime() - DIAS_LECTURA * 86400000).toISOString().slice(0, 10);
  var lecturas = [];
  valores.slice(1).forEach(function (fila) {
    var dato = function (n) { var i = col(n); return i < 0 ? '' : fila[i]; };
    if (/^eliminad/i.test(String(dato('Estado')).trim())) return;
    var codigo = String(dato('Codigo') || '').trim();
    var equipo = String(dato('Equipo') || '').trim();
    if (!codigo || !equipo) return;
    if (a.equipos.length && a.equipos.indexOf(equipo) < 0) return;
    if (!_seCumple(a, fila[col(a.col)])) return;
    var fecha = _fechaIso(dato('Fecha'));
    if (!fecha || fecha < limiteFecha) return;
    if (_instante(dato('FechaRegistro')) < desde) return;
    var tecnico = String(dato('Tecnico') || '').trim() === 'Otras' ? dato('TecnicoOtro') : dato('Tecnico');
    lecturas.push({ codigo: codigo, equipo: equipo, valor: String(fila[col(a.col)]).trim(), fecha: fecha, hora: String(dato('Hora') || '').trim(),
      tecnico: String(tecnico || dato('RegistradoPor') || '').trim(), formato: String(dato('Formato') || '').trim() });
  });
  return lecturas;
}

function _escapar(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function _fechaLegible(iso) {
  var p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
}

/** El enlace que abre en la app la orden de trabajo ya llena. */
function _enlaceOrden(sede, a, lectura) {
  var p = function (k, v) { return k + '=' + encodeURIComponent(v); };
  var detalle = a.label + ' ' + lectura.valor + (a.unidad && a.tipoCampo === 'numero' ? ' ' + a.unidad : '');
  return URL_APP + '#/nueva?' + [p('sede', sede.clave), p('equipo', lectura.equipo), p('aviso', a.nombre), p('descripcion', a.nombre + ' — ' + lectura.equipo),
    p('detalle', detalle), p('prioridad', a.prioridad), p('lectura', lectura.codigo), p('fecha', lectura.fecha)].join('&');
}

/** Manda el correo de una lectura a los correos permitidos de la alerta. */
function _enviarAviso(sede, a, lectura, correos) {
  var enlace = _enlaceOrden(sede, a, lectura);
  var valor = lectura.valor + (a.unidad && a.tipoCampo === 'numero' ? ' ' + a.unidad : '');
  var asunto = a.nombre + ' — ' + lectura.equipo + ' (' + sede.nombre + ')';
  var cuando = _fechaLegible(lectura.fecha) + (lectura.hora ? ' ' + lectura.hora : '');
  var texto = a.nombre + ': ' + a.label + ' de ' + lectura.equipo + ' (' + sede.nombre + ') en ' + valor + ', ' + _textoCondicion(a) + '.\n\n'
    + 'Lectura: ' + lectura.codigo + ' · ' + cuando + '\n'
    + 'Tomada por: ' + (lectura.tecnico || '—') + '\n'
    + (lectura.formato ? 'Formato: ' + lectura.formato + '\n' : '') + '\n'
    + 'Crear la orden de trabajo:\n' + enlace + '\n\n'
    + 'Aviso automático del Sistema SolucionAIRE (Configuración → Alertas).';
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;max-width:560px">'
    + '<p><b>' + _escapar(a.nombre) + '</b></p>'
    + '<p>' + _escapar(a.label) + ' de <b>' + _escapar(lectura.equipo) + '</b> (' + _escapar(sede.nombre) + ') en '
    + '<b style="color:#b91c1c">' + _escapar(valor) + '</b>, ' + _escapar(_textoCondicion(a)) + '.</p>'
    + '<table style="border-collapse:collapse;font-size:13px;margin:8px 0 16px">'
    + '<tr><td style="padding:3px 12px 3px 0;color:#6b7280">Lectura</td><td>' + _escapar(lectura.codigo) + ' · ' + _escapar(cuando) + '</td></tr>'
    + '<tr><td style="padding:3px 12px 3px 0;color:#6b7280">Tomada por</td><td>' + _escapar(lectura.tecnico || '—') + '</td></tr>'
    + (lectura.formato ? '<tr><td style="padding:3px 12px 3px 0;color:#6b7280">Formato</td><td>' + _escapar(lectura.formato) + '</td></tr>' : '')
    + '</table>'
    + '<p><a href="' + _escapar(enlace) + '" style="display:inline-block;background:#0a5a8a;color:#ffffff;text-decoration:none;'
    + 'padding:10px 18px;border-radius:8px;font-weight:bold">Crear la orden de trabajo</a></p>'
    + '<p style="color:#6b7280;font-size:12px">El enlace abre la app con la orden ya llena para revisarla y guardarla '
    + '(hace falta entrar como administrador a ' + _escapar(sede.nombre) + ').<br>Aviso automático del Sistema SolucionAIRE (Configuración → Alertas).</p></div>';
  MailApp.sendEmail({ to: correos.join(','), subject: asunto, body: texto, htmlBody: html });
}

/** La revisión: la corre el disparador cada 10 minutos; también se puede
 *  correr a mano. Devuelve los avisos que mandó. */
function revisarAlertas() {
  var sede = _sede();
  var desde = parseInt(_propiedad('AVISAR_DESDE'), 10) || 0;
  if (!desde) throw new Error('Los avisos no están instalados: ejecuta instalarAvisos.');
  var ahora = Date.now();
  var hoyIso = Utilities.formatDate(new Date(ahora), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var libro = SpreadsheetApp.openById(sede.hoja);
  var dominios = _dominios();
  var avisados = _memoria('AVISADOS');   // alerta:lectura → cuándo
  var ultimo = _memoria('ULTIMO_AVISO'); // alerta:equipo → cuándo
  var enviados = [], omitidos = [];
  _alertas(libro).forEach(function (a) {
    var correos = a.correos.filter(function (c) { return _correoPermitido(c, dominios); });
    if (!correos.length) { omitidos.push(a.nombre + ' (ningún correo de los dominios permitidos)'); return; }
    _lecturasQueCumplen(libro, a, desde, hoyIso).forEach(function (l) {
      var clave = a.id + ':' + l.codigo;
      if (avisados[clave]) return;
      avisados[clave] = ahora;
      var porEquipo = a.id + ':' + l.equipo;
      if (ultimo[porEquipo] && ahora - ultimo[porEquipo] < a.horas * 3600000) return; // ya se avisó hace poco
      if (enviados.length >= MAX_CORREOS_POR_REVISION) return;
      _enviarAviso(sede, a, l, correos);
      ultimo[porEquipo] = ahora;
      enviados.push(a.nombre + ': ' + l.equipo + ' ' + l.valor + ' (' + l.codigo + ')');
    });
  });
  _guardarMemoria('AVISADOS', avisados, ahora, DIAS_RECUERDO);
  _guardarMemoria('ULTIMO_AVISO', ultimo, ahora, 8);
  if (omitidos.length) console.log('Sin correos permitidos: ' + omitidos.join(', ') + '.');
  console.log(enviados.length ? 'Avisos enviados: ' + enviados.join(', ') + '.' : 'Sin lecturas nuevas que cumplan una alerta.');
  return enviados;
}

/** Programa la revisión cada 10 minutos. Si ya estaba, no la duplica. Las
 *  lecturas guardadas antes de instalar no se avisan. */
function instalarAvisos() {
  var sede = _sede();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === FUNCION) ScriptApp.deleteTrigger(t);
  });
  if (!_propiedad('AVISAR_DESDE')) PropertiesService.getScriptProperties().setProperty('AVISAR_DESDE', String(Date.now()));
  ScriptApp.newTrigger(FUNCION).timeBased().everyMinutes(MINUTOS_REVISION).create();
  console.log('Listo: cada ' + MINUTOS_REVISION + ' minutos se revisan las alertas de ' + sede.nombre + '.');
}

/** Deja de avisar (no borra nada de la hoja). */
function quitarAvisos() {
  var quitados = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === FUNCION) { ScriptApp.deleteTrigger(t); quitados++; }
  });
  console.log(quitados ? 'Listo: ya no se revisan las alertas.' : 'No había avisos programados.');
}

/** Revisa la configuración sin mandar nada: la sede, la hoja y las alertas. */
function probarConfiguracion() {
  var sede;
  try { sede = _sede(); } catch (e) { console.log(e.message); return false; }
  var libro;
  try { libro = SpreadsheetApp.openById(sede.hoja); }
  catch (e) { console.log('Esta cuenta no puede abrir la hoja de ' + sede.nombre + ': ' + (e && e.message ? e.message : e)); return false; }
  var alertas = _alertas(libro);
  var dominios = _dominios();
  var programado = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === FUNCION; });
  console.log('Todo listo para ' + sede.nombre + '. '
    + (alertas.length ? 'Alertas activas: ' + alertas.map(function (a) { return a.nombre + ' → ' + a.correos.filter(function (c) { return _correoPermitido(c, dominios); }).join(', '); }).join('; ') + '.'
      : 'Todavía no hay alertas publicadas (se arman en la app: Configuración → Alertas).')
    + (dominios.length ? ' Solo se avisa a: ' + dominios.join(', ') + '.' : ' Sin DOMINIOS_PERMITIDOS: se avisa a cualquier correo de las alertas.')
    + (programado ? ' La revisión está programada.' : ' Falta programarla: ejecuta instalarAvisos.'));
  return true;
}

/** Manda un correo de muestra con la primera alerta activa. */
function enviarCorreoDePrueba() {
  var sede = _sede();
  var a = _alertas(SpreadsheetApp.openById(sede.hoja))[0];
  if (!a) { console.log('No hay alertas publicadas: arma una en la app (Configuración → Alertas).'); return; }
  var correos = a.correos.filter(function (c) { return _correoPermitido(c, _dominios()); });
  if (!correos.length) { console.log('La alerta "' + a.nombre + '" no tiene correos de los dominios permitidos.'); return; }
  var hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var valor = a.tipoCampo === 'lista' ? a.opciones[0] : String(a.condicion === 'menor' ? a.valor - 1 : a.condicion === 'mayor' ? a.valor + 1 : (a.max !== null ? a.max + 1 : a.min - 1));
  _enviarAviso(sede, a, { codigo: 'PRUEBA', equipo: a.equipos[0] || 'EQUIPO', valor: valor, fecha: hoy, hora: '', tecnico: 'Correo de prueba', formato: '' }, correos);
  console.log('Correo de prueba de "' + a.nombre + '" enviado a ' + correos.join(', ') + '.');
}
