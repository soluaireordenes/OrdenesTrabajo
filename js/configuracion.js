// Configuración de la operación: lo que el equipo arma desde la app.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CONFIGURACIÓN DE LA OPERACIÓN

   Lo que el equipo arma desde la app, sin tocar el código: las pestañas y
   los formatos de lectura de Reportes (qué variables lleva cada equipo).
   Todo es DATO, nunca código: textos, números y listas que la app revisa
   al leerlos (_cfgValidar) y siempre pinta escapados. Lo que no pasa la
   revisión no se aplica.

   Quién hace qué (lo impone el proxy, no solo la pantalla):
     • Admin: publica directo, aprueba o rechaza propuestas, archiva y
       vuelve a una versión anterior.
     • Editor (rol "editor" en la hoja Usuarios): arma los cambios, que
       quedan como propuesta hasta que un admin los apruebe.
     • Operario: usa lo publicado.

   Dónde queda (pestañas de la hoja de la sede):
     • CfgPublicada: lo vigente, una fila por elemento, con su versión.
     • CfgPropuestas: los cambios de los editores (pendientes, aprobados,
       rechazados o retirados).
     • CfgHistorial: cada versión publicada, para ver quién cambió qué y
       volver a una anterior.

   Un formato del sistema (los de Perú) también se puede cambiar: la versión
   de la app lo reemplaza, y archivarla vuelve al original. Una variable que
   ya se publicó no se borra: se archiva (sale del formulario, pero sus
   lecturas viejas se siguen viendo y graficando, y su columna no se toca).
══════════════════════════════════════════════ */
const CFG_HOJA_PUBLICADA = 'CfgPublicada';
const CFG_HOJA_PROPUESTAS = 'CfgPropuestas';
const CFG_HOJA_HISTORIAL = 'CfgHistorial';
const CFG_COLS_PUBLICADA = ['Id', 'Tipo', 'Nombre', 'Version', 'Datos', 'Estado', 'Por', 'Fecha'];
const CFG_COLS_PROPUESTAS = ['Codigo', 'Id', 'Tipo', 'Nombre', 'Accion', 'Datos', 'VersionBase', 'Motivo', 'Estado', 'Por', 'Fecha', 'RevisadoPor', 'FechaRevision', 'Nota'];
const CFG_COLS_HISTORIAL = ['Id', 'Version', 'Tipo', 'Nombre', 'Accion', 'Estado', 'Datos', 'Por', 'AprobadoPor', 'Motivo', 'Fecha'];
const CFG_TIPOS = { pestana: 'Pestaña de lecturas', formato: 'Formato de lectura' };
const CFG_ACCIONES = { crear: 'Crear', editar: 'Cambiar', archivar: 'Archivar', activar: 'Volver a activar' };
const CFG_TIPOS_CAMPO = { numero: 'Número', lista: 'Lista de opciones', sino: 'Sí / No', estado: 'Estado del equipo', texto: 'Texto' };
// Una celda de Google guarda hasta 50.000 caracteres.
const CFG_MAX_DATOS = 45000;
const CFG_MAX_CAMPOS = 100;
const CFG_RE_ID = /^cfg-[a-z0-9]{6,16}$/;
const CFG_RE_COL = /^[A-Za-z][A-Za-z0-9]{0,47}$/;
const CFG_RE_CLAVE = /^[a-z][A-Za-z0-9_]{1,40}$/;
const _LS_CFG = 'cfgOperacion_';
const CFG_RELEER_MS = 5 * 60 * 1000;

// sede → { publicada: [elementos], propuestas: [filas], leidoEn }
var _cfgSedes = {};

/* ── Revisión de lo que viene de la hoja ── */

/** Texto de una línea, sin caracteres de control y con un largo máximo. */
function _cfgTexto(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function _cfgListaTextos(v, max, cuantos) {
  if (!Array.isArray(v)) return [];
  const vistos = new Set();
  return v.map(x => _cfgTexto(x, max)).filter(x => x && !vistos.has(x.toLowerCase()) && vistos.add(x.toLowerCase())).slice(0, cuantos);
}

function _cfgValidarPestana(d) {
  if (!d || typeof d !== 'object') return null;
  const label = _cfgTexto(d.label, 30);
  const titulo = _cfgTexto(d.titulo, 80) || label;
  const hoja = String(d.hoja || '');
  const codigo = String(d.codigo || '').toUpperCase();
  if (!label || !/^Lecturas[A-Za-z0-9]{1,40}$/.test(hoja) || !/^[A-Z]{2,4}$/.test(codigo)) return null;
  return { label, titulo, hoja, codigo };
}

function _cfgValidarCampo(c) {
  if (!c || typeof c !== 'object' || !CFG_RE_COL.test(String(c.col || ''))) return null;
  const tipo = Object.prototype.hasOwnProperty.call(CFG_TIPOS_CAMPO, c.tipo) ? c.tipo : 'numero';
  const label = _cfgTexto(c.label, 80);
  if (!label) return null;
  const campo = { col: String(c.col), label, grupo: _cfgTexto(c.grupo, 40) || 'Variables', tipo,
    unidad: tipo === 'numero' ? _cfgTexto(c.unidad, 12).replace(/[[\]]/g, '') : '',
    opciones: tipo === 'lista' ? _cfgListaTextos(c.opciones, 40, 30) : [],
    requerido: c.requerido === true, archivado: c.archivado === true,
    horometro: tipo === 'numero' && c.horometro === true, entero: tipo === 'numero' && (c.entero === true || c.horometro === true),
    grafica: tipo === 'lista' && c.grafica === true };
  if (tipo === 'lista' && campo.opciones.length < 2) return null;
  return campo;
}

function _cfgValidarFormato(d) {
  if (!d || typeof d !== 'object') return null;
  const titulo = _cfgTexto(d.titulo, 60);
  const pestana = String(d.pestana || '');
  const base = String(d.base || '');
  const prefijo = String(d.prefijo || '');
  if (!titulo || !CFG_RE_CLAVE.test(pestana) || !/^[A-Z][A-Za-z0-9]{1,5}$/.test(prefijo)) return null;
  if (base && !Object.prototype.hasOwnProperty.call(FORMATOS_EQUIPOS, base)) return null;
  const equipos = _cfgListaTextos(d.equipos, 60, 300);
  const cols = new Set();
  const campos = (Array.isArray(d.campos) ? d.campos : []).slice(0, CFG_MAX_CAMPOS).map(_cfgValidarCampo)
    .filter(c => c && !cols.has(c.col) && cols.add(c.col));
  if (!equipos.length || !campos.some(c => !c.archivado)) return null;
  return { titulo, pestana, base, prefijo, equipos, campos };
}

function _cfgValidar(tipo, datos) {
  if (tipo === 'pestana') return _cfgValidarPestana(datos);
  if (tipo === 'formato') return _cfgValidarFormato(datos);
  return null;
}

/** Una fila de CfgPublicada (o del historial) como elemento, o null si no
 *  pasa la revisión. */
function _cfgParsear(fila) {
  const id = String(fila.Id || '').trim();
  const tipo = String(fila.Tipo || '').trim();
  if (!CFG_RE_ID.test(id) || !Object.prototype.hasOwnProperty.call(CFG_TIPOS, tipo)) return null;
  let datos;
  try { datos = JSON.parse(String(fila.Datos || '')); } catch (_) { return null; }
  const limpio = _cfgValidar(tipo, datos);
  if (!limpio) return null;
  return { Id: id, Tipo: tipo, Nombre: _cfgTexto(fila.Nombre, 80) || _cfgNombreDe(tipo, limpio), Version: parseInt(fila.Version, 10) || 1,
    Datos: limpio, Estado: fila.Estado === 'Archivado' ? 'Archivado' : 'Activo', Por: _cfgTexto(fila.Por, 80), Fecha: String(fila.Fecha || '') };
}

function _cfgParsearPropuesta(fila) {
  const base = _cfgParsear({ ...fila, Version: fila.VersionBase });
  if (!base || !/^PR-\d+/.test(String(fila.Codigo || ''))) return null;
  return { ...base, Codigo: String(fila.Codigo), VersionBase: parseInt(fila.VersionBase, 10) || 0,
    Accion: Object.prototype.hasOwnProperty.call(CFG_ACCIONES, fila.Accion) ? fila.Accion : 'editar',
    Motivo: _cfgTexto(fila.Motivo, 300), EstadoPropuesta: ['Pendiente', 'Aprobada', 'Rechazada', 'Retirada'].includes(fila.Estado) ? fila.Estado : 'Pendiente',
    RevisadoPor: _cfgTexto(fila.RevisadoPor, 80), FechaRevision: String(fila.FechaRevision || ''), Nota: _cfgTexto(fila.Nota, 300) };
}

function _cfgNombreDe(tipo, datos) {
  return tipo === 'pestana' ? datos.label : datos.titulo;
}

/* ── Lo publicado de cada sede ── */

function _cfgDe(sede) { return _cfgSedes[sede] || { publicada: [], propuestas: [] }; }
function _cfgItem(sede, id) { return _cfgDe(sede).publicada.find(x => x.Id === id) || null; }
function _cfgActivos(sede, tipo) { return _cfgDe(sede).publicada.filter(x => x.Tipo === tipo && x.Estado !== 'Archivado'); }
function _cfgPendientes(sede) { return _cfgDe(sede).propuestas.filter(p => p.EstadoPropuesta === 'Pendiente'); }

/** La clave (la de los ids de la pantalla) de una pestaña creada en la app. */
function _cfgClavePestana(item) { return 'cf' + item.Id.slice(4); }

/** Las pestañas de lecturas creadas en la app que tienen algún formato. */
function _cfgPestanasLectura(sede) {
  return _cfgActivos(sede, 'pestana').map(it => ({
    key: _cfgClavePestana(it), label: it.Datos.label, titulo: it.Datos.titulo, hoja: it.Datos.hoja, codigo: it.Datos.codigo,
    formatos: [], cfgId: it.Id,
  })).filter(p => _cfgFormatosDePestana(sede, p.key).length);
}

/** El formato que arma la app para el motor de lecturas (formatos-equipos.js). */
function _cfgFormatoMotor(item, id) {
  const d = item.Datos;
  return { id: id || item.Id, cfgId: item.Id, titulo: d.titulo, equipos: d.equipos.slice(), campos: d.campos.map(_cfgCampoMotor) };
}

function _cfgCampoMotor(c) {
  const campo = { grupo: c.grupo || 'Variables', id: c.col, col: c.col, label: c.label + (c.unidad ? ` [${c.unidad}]` : '') };
  if (c.tipo === 'lista') campo.opciones = c.opciones.slice();
  if (c.tipo === 'sino') campo.opciones = SI_NO_LECTURA.slice();
  if (c.tipo === 'estado') campo.opciones = ESTADOS_EQUIPO_LECTURA.slice();
  if (c.grafica) { campo.escala = c.opciones.slice(); campo.escalon = true; }
  if (c.tipo === 'texto') campo.texto = true;
  if (c.requerido) campo.requerido = true;
  if (c.horometro) campo.horometro = true;
  if (c.entero) campo.entero = true;
  if (c.archivado) campo.archivado = true;
  return campo;
}

/** Los formatos creados en la app para una pestaña (sin los que cambian uno del sistema). */
function _cfgFormatosDePestana(sede, clave) {
  return _cfgActivos(sede, 'formato').filter(x => x.Datos.pestana === clave && !x.Datos.base).map(x => _cfgFormatoMotor(x));
}

/** La versión de la app de un formato del sistema, si la hay. */
function _cfgFormatoQueReemplaza(sede, idBase) {
  const item = _cfgActivos(sede, 'formato').find(x => x.Datos.base === idBase);
  return item ? _cfgFormatoMotor(item, idBase) : null;
}

/* ── Leer y guardar ── */

/** Lee una pestaña que puede no existir todavía (vacía si no está). */
function _cfgLeerHoja(nombre) { return _leerHojaSiExiste(nombre); }

function _cfgFilaPlana(f, cols) {
  return Object.fromEntries(cols.map(c => [c, String(f[c] ?? '')]));
}

/** Pone en memoria (y en el equipo, para usarla sin señal) la configuración
 *  de la sede, y la aplica. */
function _cfgGuardarLocal(sede, filasPublicadas, filasPropuestas) {
  const porId = new Map();
  filasPublicadas.map(_cfgParsear).filter(Boolean).forEach(it => {
    const antes = porId.get(it.Id);
    if (!antes || it.Version >= antes.Version) porId.set(it.Id, it);
  });
  _cfgSedes[sede] = { publicada: [...porId.values()], propuestas: filasPropuestas.map(_cfgParsearPropuesta).filter(Boolean), leidoEn: Date.now(),
    filas: { publicada: filasPublicadas.map(f => _cfgFilaPlana(f, CFG_COLS_PUBLICADA)), propuestas: filasPropuestas.map(f => _cfgFilaPlana(f, CFG_COLS_PROPUESTAS)) } };
  try { localStorage.setItem(_LS_CFG + sede, JSON.stringify(_cfgSedes[sede].filas)); } catch (_) { /* navegador sin almacenamiento */ }
  _cfgAplicar(sede);
}

// Al arrancar: la última configuración guardada en este equipo.
Object.keys(OPERACIONES).forEach(sede => {
  try {
    const guardada = JSON.parse(localStorage.getItem(_LS_CFG + sede) || 'null');
    if (guardada && Array.isArray(guardada.publicada)) {
      _cfgGuardarLocal(sede, guardada.publicada, Array.isArray(guardada.propuestas) ? guardada.propuestas : []);
      _cfgSedes[sede].leidoEn = 0; // se vuelve a leer de la hoja al entrar
    }
  } catch (_) { /* navegador sin almacenamiento o copia dañada: se espera a la hoja */ }
});

/** Trae la configuración de la sede activa. Todos leen lo publicado; las
 *  propuestas, solo quien puede configurar. */
async function cargarConfiguracion({ forzar = false } = {}) {
  const sede = operacionActual;
  if (!googleAccessToken || !sede) return;
  const actual = _cfgSedes[sede];
  if (!forzar && actual && actual.leidoEn && Date.now() - actual.leidoEn < CFG_RELEER_MS) return;
  try {
    const [publicada, propuestas] = await Promise.all([
      _cfgLeerHoja(CFG_HOJA_PUBLICADA),
      puedeConfigurar() ? _cfgLeerHoja(CFG_HOJA_PROPUESTAS) : Promise.resolve(null),
    ]);
    if (sede !== operacionActual) return; // se cambió de sede mientras llegaba
    _cfgGuardarLocal(sede, publicada, propuestas || (actual?.filas?.propuestas || []));
    if (document.getElementById('panel-configuracion')?.classList.contains('active')) renderConfiguracion();
  } catch (e) {
    _reportarError('configuración de la operación', e);
  }
}

// Firma de lo que se aplicó por sede: si no cambió, no se rehace nada.
var _cfgFirmaAplicada = {};

/** Aplica la configuración de la sede: sus pestañas y formatos de lectura en
 *  Reportes, Variables y el Dashboard. */
function _cfgAplicar(sede) {
  const firma = JSON.stringify(_cfgDe(sede).publicada.map(x => [x.Id, x.Version, x.Estado]));
  if (_cfgFirmaAplicada[sede] === firma) return;
  _cfgFirmaAplicada[sede] = firma;
  _cfgRegistrarApartadosVariables(sede);
  if (sede === operacionActual) {
    try { _formatosRehacer(); } catch (e) { console.warn('Formatos:', e.message); }
    try { renderSidebarOperaciones(); } catch (_) { /* el menú se dibuja al terminar de cargar */ }
  }
}

/** Las pestañas de Variables de las pestañas de lecturas creadas en la app. */
function _cfgRegistrarApartadosVariables(sede) {
  for (let i = VARIABLES_APARTADOS.length - 1; i >= 0; i--) {
    if (VARIABLES_APARTADOS[i].cfgSede === sede) VARIABLES_APARTADOS.splice(i, 1);
  }
  _cfgPestanasLectura(sede).forEach(p => VARIABLES_APARTADOS.push(Object.assign(_apartadoVariablesDeFormato(sede, p), { cfgSede: sede })));
}

function _cfgUsuario() { return currentUser?.name || currentUser?.email || 'Sistema'; }

function _cfgNuevoId() {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return 'cfg-' + Array.from(a, b => '0123456789abcdefghijklmnopqrstuvwxyz'[b % 36]).join('');
}

function _cfgDatosComoTexto(datos) {
  const json = JSON.stringify(datos);
  if (json.length > CFG_MAX_DATOS) throw new Error('Es demasiado grande para guardarse: quita variables o equipos.');
  return json;
}

/** Publica una versión (solo admin): la deja vigente en CfgPublicada y la
 *  anota en CfgHistorial. Antes de escribir relee la hoja: si otro admin
 *  publicó otra versión mientras tanto, no la pisa. */
async function _cfgPublicar(sede, { Id, Tipo, Datos, Estado = 'Activo' }, { accion, versionBase, por, aprobadoPor = '', motivo = '' }) {
  if (!esAdmin()) throw new Error('Solo un administrador puede publicar.');
  const limpio = _cfgValidar(Tipo, Datos);
  if (!limpio) throw new Error('La configuración no es válida.');
  const filas = await _cfgLeerHoja(CFG_HOJA_PUBLICADA);
  const vigente = filas.map(_cfgParsear).filter(x => x && x.Id === Id).sort((a, b) => b.Version - a.Version)[0];
  const versionVigente = vigente ? vigente.Version : 0;
  if (versionBase !== undefined && versionBase !== versionVigente) {
    throw new Error(`Mientras tanto se publicó otra versión (la ${versionVigente}). Vuelve a abrirlo y repite el cambio sobre la versión nueva.`);
  }
  // Una variable publicada nunca se pierde: si la versión nueva no la trae
  // (volver a una versión vieja, una propuesta hecha antes de que se
  // agregara), queda archivada, con sus lecturas.
  if (Tipo === 'formato' && vigente) {
    const cols = new Set(limpio.campos.map(c => c.col));
    vigente.Datos.campos.filter(c => !cols.has(c.col)).forEach(c => limpio.campos.push({ ...c, archivado: true }));
  }
  const json = _cfgDatosComoTexto(limpio);
  const version = versionVigente + 1;
  const fecha = new Date().toISOString();
  const nombre = _cfgNombreDe(Tipo, limpio);
  const autor = por || _cfgUsuario();
  await _actualizarFilaPorClave(CFG_HOJA_PUBLICADA, CFG_COLS_PUBLICADA, 'Id', Id,
    { Id, Tipo, Nombre: nombre, Version: version, Datos: json, Estado, Por: autor, Fecha: fecha });
  const colsH = await asegurarHoja(CFG_HOJA_HISTORIAL, CFG_COLS_HISTORIAL);
  await appendHoja(CFG_HOJA_HISTORIAL, [_filaSegunEncabezados(colsH, { Id, Version: version, Tipo, Nombre: nombre, Accion: accion, Estado,
    Datos: json, Por: autor, AprobadoPor: aprobadoPor || _cfgUsuario(), Motivo: motivo, Fecha: fecha })]);
  _invalidarCacheHoja(CFG_HOJA_PUBLICADA);
  _invalidarCacheHoja(CFG_HOJA_HISTORIAL);
  const actual = _cfgDe(sede);
  const publicada = (actual.filas?.publicada || []).filter(f => f.Id !== Id)
    .concat([{ Id, Tipo, Nombre: nombre, Version: String(version), Datos: json, Estado, Por: autor, Fecha: fecha }]);
  _cfgGuardarLocal(sede, publicada, actual.filas?.propuestas || []);
  if (_cfgHistorialCache[sede]) delete _cfgHistorialCache[sede];
  return version;
}

/** Deja un cambio como propuesta (editor) para que un admin lo apruebe. */
async function _cfgProponer(sede, { Id, Tipo, Datos }, { accion, versionBase, motivo }) {
  const limpio = _cfgValidar(Tipo, Datos);
  if (!limpio) throw new Error('La configuración no es válida.');
  const json = _cfgDatosComoTexto(limpio);
  const cols = await asegurarHoja(CFG_HOJA_PROPUESTAS, CFG_COLS_PROPUESTAS);
  const actual = _cfgDe(sede);
  const codigo = _codigoConsecutivoUnico('PR', actual.filas?.propuestas || [], 4);
  const fila = { Codigo: codigo, Id, Tipo, Nombre: _cfgNombreDe(Tipo, limpio), Accion: accion, Datos: json, VersionBase: versionBase || 0,
    Motivo: _cfgTexto(motivo, 300), Estado: 'Pendiente', Por: _cfgUsuario(), Fecha: new Date().toISOString(), RevisadoPor: '', FechaRevision: '', Nota: '' };
  await appendHoja(CFG_HOJA_PROPUESTAS, [_filaSegunEncabezados(cols, fila)]);
  _invalidarCacheHoja(CFG_HOJA_PROPUESTAS);
  _cfgGuardarLocal(sede, actual.filas?.publicada || [], (actual.filas?.propuestas || []).concat([_cfgFilaPlana(fila, CFG_COLS_PROPUESTAS)]));
  return codigo;
}

async function _cfgMarcarPropuesta(sede, codigo, cambios) {
  await _actualizarFilaPorClave(CFG_HOJA_PROPUESTAS, CFG_COLS_PROPUESTAS, 'Codigo', codigo, cambios);
  _invalidarCacheHoja(CFG_HOJA_PROPUESTAS);
  const actual = _cfgDe(sede);
  _cfgGuardarLocal(sede, actual.filas?.publicada || [], (actual.filas?.propuestas || []).map(f => f.Codigo === codigo ? { ...f, ...cambios } : f));
}

/** Guarda un cambio: un admin lo publica; un editor lo deja propuesto. */
async function _cfgGuardarCambio(sede, elemento, { accion, versionBase, motivo }) {
  if (esAdmin()) {
    const version = await _cfgPublicar(sede, elemento, { accion, versionBase, motivo });
    return { publicado: true, version };
  }
  if (!esEditor()) throw new Error('Solo un editor o un administrador puede cambiar la configuración.');
  const codigo = await _cfgProponer(sede, elemento, { accion, versionBase, motivo });
  return { publicado: false, codigo };
}

/* ── Pantalla: Configuración ── */

let _cfgSubActual = 'formatos';
// Lo que se está editando: { tipo, id, datos, versionBase, nuevo }
let _cfgEdicion = null;

function inicializarPanelConfiguracion() {
  _cfgEdicion = null;
  renderConfiguracion();
  cargarConfiguracion({ forzar: true });
}

function cfgMostrarSubTab(nombre) {
  if (!['formatos', 'aprobar', 'historial'].includes(nombre)) nombre = 'formatos';
  _cfgSubActual = nombre;
  _rutaSubpestana('configuracion', nombre);
  const panel = document.getElementById('panel-configuracion');
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.toggle('active', p.id === 'cfgSub-' + nombre));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.toggle('active', b.dataset.cfgtab === nombre));
  if (nombre === 'historial') renderCfgHistorial();
  else renderConfiguracion();
}

function renderConfiguracion() {
  const sede = operacionActual;
  const nombreSede = OPERACIONES[sede]?.nombre || sede;
  const intro = document.getElementById('cfgIntro');
  if (intro) {
    intro.textContent = esAdmin()
      ? `Lo que se publique aquí cambia los formularios de ${nombreSede} sin tocar el código. Los cambios de los editores llegan a "Por aprobar".`
      : `Lo que armes aquí queda como propuesta: un administrador la revisa y la publica en ${nombreSede}.`;
  }
  const pendientes = _cfgPendientes(sede).length;
  const contador = document.getElementById('cfgContadorAprobar');
  if (contador) { contador.textContent = pendientes; contador.hidden = !pendientes; }
  const tabAprobar = document.querySelector('#panel-configuracion .inv-subtab[data-cfgtab="aprobar"] .cfg-tab-texto');
  if (tabAprobar) tabAprobar.textContent = esAdmin() ? 'Por aprobar' : 'Mis propuestas';
  if (_cfgSubActual === 'formatos') renderCfgFormatos();
  if (_cfgSubActual === 'aprobar') renderCfgPropuestas();
}

/* ── Formatos de lectura ── */

/** Las pestañas de lecturas de la sede para la pantalla de configuración:
 *  las del sistema y las creadas en la app (también las vacías). */
function _cfgPestanasParaEditar(sede) {
  const delSistema = (PESTANAS_FORMATOS_POR_SEDE[sede] || []).map(p => ({ key: p.key, label: p.label, titulo: p.titulo, sistema: true, formatos: p.formatos }));
  const creadas = _cfgDe(sede).publicada.filter(x => x.Tipo === 'pestana').map(it => ({
    key: _cfgClavePestana(it), label: it.Datos.label, titulo: it.Datos.titulo, item: it, archivada: it.Estado === 'Archivado' }));
  return delSistema.concat(creadas);
}

/** Los formatos de una pestaña para la pantalla: los del sistema (con su
 *  versión de la app, si la hay) y los creados en la app. */
function _cfgFormatosParaEditar(sede, p) {
  const formatos = _cfgDe(sede).publicada.filter(x => x.Tipo === 'formato');
  const delSistema = (p.formatos || []).map(idBase => {
    const item = formatos.find(x => x.Datos.base === idBase) || null;
    const efectivo = item && item.Estado !== 'Archivado' ? item.Datos : _cfgDesdeFormatoCodigo(idBase, p.key);
    return { idBase, item, datos: efectivo, sistema: true };
  });
  const creados = formatos.filter(x => x.Datos.pestana === p.key && !x.Datos.base).map(item => ({ item, datos: item.Datos, archivado: item.Estado === 'Archivado' }));
  return delSistema.concat(creados);
}

/** Un formato del sistema (FORMATOS_EQUIPOS) en la forma que se edita. */
function _cfgDesdeFormatoCodigo(idBase, pestana) {
  const f = FORMATOS_EQUIPOS[idBase];
  const prefijo = (/^[A-Z][a-z]+/.exec((f.campos[0] || {}).col || '') || ['Cod'])[0].slice(0, 6);
  const igual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  return {
    titulo: f.titulo, pestana, base: idBase, prefijo, equipos: f.equipos.slice(),
    campos: f.campos.map(c => {
      const tipo = c.texto ? 'texto' : c.opciones ? (igual(c.opciones, SI_NO_LECTURA) ? 'sino' : igual(c.opciones, ESTADOS_EQUIPO_LECTURA) ? 'estado' : 'lista') : 'numero';
      const m = tipo === 'numero' ? /^(.*?)\s*\[([^\]]+)\]$/.exec(c.label) : null;
      return { col: c.col, label: m ? m[1] : c.label, unidad: m ? m[2] : '', grupo: c.grupo, tipo,
        opciones: tipo === 'lista' ? c.opciones.slice() : [], requerido: !!c.requerido, horometro: !!c.horometro,
        entero: !!(c.entero || c.horometro), grafica: !!c.escala, archivado: false };
    }),
  };
}

function _cfgPendienteDe(sede, id) {
  return _cfgPendientes(sede).find(p => p.Id === id) || null;
}

function renderCfgFormatos() {
  const cont = document.getElementById('cfgFormatos');
  if (!cont) return;
  if (_cfgEdicion) { cont.innerHTML = String(_cfgHtmlEditor()); _cfgPintarVistaPrevia(); return; }
  const sede = operacionActual;
  const pestanas = _cfgPestanasParaEditar(sede);
  const etiquetaGuardar = esAdmin() ? '' : ' (queda como propuesta)';
  cont.innerHTML = String(html`
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" data-onclick="cfgNuevaPestana()">Nueva pestaña de lecturas${etiquetaGuardar}</button>
      ${pestanas.length ? html`<button type="button" class="btn btn-ghost" data-onclick="cfgNuevoFormato('')">Nuevo formato${etiquetaGuardar}</button>` : ''}
    </div>
    ${pestanas.length ? '' : html`<div class="card"><div class="card-body relleno-18 cap-sub">${OPERACIONES[sede]?.nombre || sede} todavía no tiene pestañas de lecturas en Reportes. Crea la primera: por ejemplo "Torres de enfriamiento", y después sus formatos (qué variables se anotan de cada equipo).</div></div>`}
    ${pestanas.map(p => _cfgHtmlTarjetaPestana(sede, p))}`);
}

function _cfgHtmlEstadoItem(sede, item, { sistema } = {}) {
  const pendiente = item ? _cfgPendienteDe(sede, item.Id) : null;
  const partes = [];
  if (sistema) partes.push(item && item.Estado !== 'Archivado' ? html`<span class="cfg-chip cfg-chip-app">Cambiado en la app · v${item.Version}</span>` : html`<span class="cfg-chip">Del sistema</span>`);
  else if (item) partes.push(item.Estado === 'Archivado' ? html`<span class="cfg-chip cfg-chip-archivado">Archivado</span>` : html`<span class="cfg-chip cfg-chip-app">Creado en la app · v${item.Version}</span>`);
  if (pendiente) partes.push(html`<span class="cfg-chip cfg-chip-pendiente">Propuesta ${pendiente.Codigo} por aprobar</span>`);
  return partes;
}

function _cfgHtmlTarjetaPestana(sede, p) {
  const formatos = _cfgFormatosParaEditar(sede, p);
  return html`
    <div class="card mb-16${p.archivada ? ' cfg-archivada' : ''}">
      <div class="card-head fila-centrada cfg-cabeza">
        <span class="cfg-cabeza-titulo">${p.label} <span class="cfg-sub">${p.titulo}</span></span>
        <span class="cfg-cabeza-acciones">
          ${p.sistema ? html`<span class="cfg-chip">Del sistema</span>` : _cfgHtmlEstadoItem(sede, p.item)}
          ${p.item ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarPestana(${html.arg(p.item.Id)})">Cambiar nombre</button>
            <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(p.item.Id)})">${p.archivada ? 'Volver a activar' : 'Archivar'}</button>` : ''}
          ${p.archivada ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgNuevoFormato(${html.arg(p.key)})">Nuevo formato</button>`}
        </span>
      </div>
      <div class="card-body relleno-14">
        ${formatos.length ? html`<div class="desplazable"><table class="tabla-datos cfg-tabla">
          <thead><tr><th>Formato</th><th>Equipos</th><th>Variables</th><th>Estado</th><th class="cfg-der">Acciones</th></tr></thead>
          <tbody>${formatos.map(f => {
            const activas = f.datos.campos.filter(c => !c.archivado).length;
            const archivadas = f.datos.campos.length - activas;
            const accionEditar = f.sistema ? html`cfgEditarFormatoSistema(${html.arg(p.key)}, ${html.arg(f.idBase)})` : html`cfgEditarFormato(${html.arg(f.item.Id)})`;
            return html`<tr${f.archivado ? html.crudo(' class="cfg-fila-archivada"') : ''}>
              <td class="cfg-fuerte">${f.datos.titulo}</td>
              <td>${f.datos.equipos.join(', ')}</td>
              <td>${activas}${archivadas ? html` <span class="cfg-sub">(${archivadas} archivada${archivadas === 1 ? '' : 's'})</span>` : ''}</td>
              <td>${_cfgHtmlEstadoItem(sede, f.item, { sistema: f.sistema })}</td>
              <td class="cfg-der cfg-nowrap">
                ${f.archivado ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="${accionEditar}">Cambiar</button>`}
                ${f.item && (f.sistema ? f.item.Estado !== 'Archivado' : true)
                  ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(f.item.Id)})">${f.sistema ? 'Volver al original' : f.archivado ? 'Volver a activar' : 'Archivar'}</button>` : ''}
              </td></tr>`;
          })}</tbody></table></div>`
          : html`<div class="cap-sub">Esta pestaña todavía no tiene formatos: no aparece en Reportes hasta que tenga uno.</div>`}
      </div>
    </div>`;
}

/* ── Crear y cambiar ── */

/** "Torres de enfriamiento" → "TorresDeEnfriamiento" (sin tildes ni signos). */
function _cfgPascal(texto, max = 30) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim()
    .split(' ').filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join('').slice(0, max);
}

function cfgNuevaPestana() {
  _cfgEdicion = { tipo: 'pestana', id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: { label: '', titulo: '', hoja: '', codigo: '' } };
  renderCfgFormatos();
}

function cfgEditarPestana(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item) return;
  if (_cfgAvisarPendiente(id)) return;
  _cfgEdicion = { tipo: 'pestana', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(item.Datos)) };
  renderCfgFormatos();
}

/** Un elemento con una propuesta sin revisar no se vuelve a cambiar hasta
 *  que un admin la apruebe o la rechace (o quien la hizo la retire). */
function _cfgAvisarPendiente(id) {
  const p = _cfgPendienteDe(operacionActual, id);
  if (!p) return false;
  aviso(`Tiene la propuesta ${p.Codigo} por aprobar. ${esAdmin() ? 'Revísala en "Por aprobar"' : 'Espera a que la revisen o retírala en "Mis propuestas"'} antes de hacerle otro cambio.`, 'info');
  return true;
}

function cfgNuevoFormato(clavePestana) {
  const sede = operacionActual;
  const pestanas = _cfgPestanasParaEditar(sede).filter(p => !p.archivada);
  const id = _cfgNuevoId();
  _cfgEdicion = { tipo: 'formato', id, nuevo: true, versionBase: 0, datos: {
    titulo: '', pestana: clavePestana || (pestanas[0] || {}).key || '', base: '', prefijo: 'C' + id.slice(4, 8), equipos: [],
    campos: [
      { col: 'C' + id.slice(4, 8) + 'Estado', label: 'Estado del equipo', grupo: 'Estado', tipo: 'estado', unidad: '', opciones: [], requerido: true, archivado: false },
      { col: 'C' + id.slice(4, 8) + 'Observaciones', label: 'Observaciones', grupo: 'Observaciones', tipo: 'texto', unidad: '', opciones: [], requerido: false, archivado: false },
    ] } };
  _cfgEdicion.publicados = new Set();
  renderCfgFormatos();
}

function cfgEditarFormato(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  _cfgEdicion = { tipo: 'formato', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(item.Datos)) };
  _cfgEdicion.publicados = new Set(item.Datos.campos.map(c => c.col));
  renderCfgFormatos();
}

/** Cambiar un formato del sistema: la primera vez se crea su versión de la
 *  app (con las mismas columnas); después se edita esa. */
function cfgEditarFormatoSistema(clavePestana, idBase) {
  const sede = operacionActual;
  const item = _cfgDe(sede).publicada.find(x => x.Tipo === 'formato' && x.Datos.base === idBase);
  if (item) {
    if (_cfgAvisarPendiente(item.Id)) return;
    const datos = item.Estado === 'Archivado' ? _cfgDesdeFormatoCodigo(idBase, clavePestana) : JSON.parse(JSON.stringify(item.Datos));
    _cfgEdicion = { tipo: 'formato', id: item.Id, nuevo: false, versionBase: item.Version, datos, volverActivo: item.Estado === 'Archivado' };
  } else {
    _cfgEdicion = { tipo: 'formato', id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: _cfgDesdeFormatoCodigo(idBase, clavePestana) };
  }
  _cfgEdicion.publicados = new Set(_cfgEdicion.datos.campos.map(c => c.col));
  renderCfgFormatos();
}

function cfgCancelarEdicion() {
  _cfgEdicion = null;
  renderCfgFormatos();
}

/* ── El editor ── */

function _cfgEquiposDeSede(sede) {
  const grupos = EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL;
  return Object.entries(grupos).map(([grupo, items]) => ({ grupo, equipos: items.map(i => String(Array.isArray(i) ? i[0] : i)) }));
}

function _cfgHtmlEditor() {
  const e = _cfgEdicion;
  const accionTexto = esAdmin() ? 'Publicar' : 'Enviar para aprobación';
  const pie = html`
    <div class="field cfg-motivo"><label for="cfgMotivo">Por qué el cambio${esAdmin() ? ' (opcional)' : ''}</label>
      <input id="cfgMotivo" maxlength="300" placeholder="${esAdmin() ? 'Queda en el historial' : 'Lo ve el administrador que lo revisa'}"></div>
    <div id="cfgEditorMsg" class="mensaje-error" role="status"></div>
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" id="cfgBtnGuardar" data-onclick="cfgGuardarEdicion()">${accionTexto}</button>
      <button type="button" class="btn btn-ghost" data-onclick="cfgCancelarEdicion()">Cancelar</button>
    </div>`;
  if (e.tipo === 'pestana') {
    return html`
      <div class="card"><div class="card-head">${e.nuevo ? 'Nueva pestaña de lecturas' : 'Cambiar la pestaña'}</div>
        <div class="card-body relleno-18">
          <p class="cap-sub cfg-p">Una pestaña de Reportes junta los formatos de un mismo tipo de equipo (por ejemplo, "Torres de enfriamiento"). Sale en Reportes, en Variables y en el Dashboard en cuanto tenga su primer formato.</p>
          <div class="rejilla-campos">
            <div class="field"><label for="cfgPesLabel">Nombre corto (el de la pestaña) *</label><input id="cfgPesLabel" maxlength="30" value="${e.datos.label}" placeholder="Torres" data-onchange="_cfgEditarValor('label', this.value)"></div>
            <div class="field"><label for="cfgPesTitulo">Título del formulario</label><input id="cfgPesTitulo" maxlength="80" value="${e.datos.titulo}" placeholder="Lectura de Torre de Enfriamiento" data-onchange="_cfgEditarValor('titulo', this.value)"></div>
          </div>
          ${pie}
        </div></div>`;
  }
  const sede = operacionActual;
  const d = e.datos;
  const pestanas = _cfgPestanasParaEditar(sede).filter(p => !p.archivada || p.key === d.pestana);
  const pestanaActual = pestanas.find(p => p.key === d.pestana);
  const grupos = _cfgEquiposDeSede(sede);
  const enLista = new Set(grupos.flatMap(g => g.equipos));
  const otros = d.equipos.filter(x => !enLista.has(x));
  const marcado = eq => d.equipos.includes(eq);
  const activos = d.campos.map((c, i) => ({ c, i })).filter(x => !x.c.archivado);
  const archivados = d.campos.map((c, i) => ({ c, i })).filter(x => x.c.archivado);
  return html`
    <div class="card"><div class="card-head">${e.nuevo ? (d.base ? 'Cambiar un formato del sistema' : 'Nuevo formato de lectura') : 'Cambiar el formato'}${d.base ? html` <span class="cfg-sub">(el original sigue guardado: "Volver al original" lo trae de vuelta)</span>` : ''}</div>
      <div class="card-body relleno-18">
        <div class="rejilla-campos">
          <div class="field"><label for="cfgForTitulo">Nombre del formato *</label><input id="cfgForTitulo" maxlength="60" value="${d.titulo}" placeholder="Torre Evapco" data-onchange="_cfgEditarValor('titulo', this.value)"></div>
          <div class="field"><label for="cfgForPestana">Pestaña de Reportes *</label>
            <select id="cfgForPestana" data-onchange="_cfgEditarValor('pestana', this.value)"${d.base || !e.nuevo ? html.crudo(' disabled') : ''}>
              ${pestanas.map(p => html`<option value="${p.key}"${p.key === d.pestana ? html.crudo(' selected') : ''}>${p.label}</option>`)}
            </select>
            ${pestanaActual ? '' : html`<div class="cap-sub">Primero crea una pestaña de lecturas.</div>`}</div>
        </div>

        <h3 class="cfg-h3">Equipos que usan este formato *</h3>
        <p class="cap-sub cfg-p">Al elegir uno de estos equipos en Reportes, el formulario muestra las variables de abajo. Un equipo va en un solo formato de la pestaña. Los equipos nuevos se agregan en Histórico por Equipo → "Equipos y técnicos de la operación".</p>
        <input id="cfgBuscarEquipo" class="cfg-buscar" placeholder="Buscar equipo…" aria-label="Buscar equipo" data-oninput="_cfgFiltrarEquipos(this.value)">
        <div class="cfg-equipos" id="cfgEquipos">
          ${grupos.filter(g => g.equipos.length).map(g => html`<fieldset class="cfg-grupo-equipos"><legend>${g.grupo}</legend>
            ${g.equipos.map(eq => html`<label class="cfg-equipo" data-equipo="${eq.toLowerCase()}"><input type="checkbox" value="${eq}"${marcado(eq) ? html.crudo(' checked') : ''} data-onchange="_cfgMarcarEquipo(this.value, this.checked)"> ${eq}</label>`)}
          </fieldset>`)}
          ${otros.length ? html`<fieldset class="cfg-grupo-equipos"><legend>Otros (ya estaban en el formato)</legend>
            ${otros.map(eq => html`<label class="cfg-equipo" data-equipo="${eq.toLowerCase()}"><input type="checkbox" value="${eq}" checked data-onchange="_cfgMarcarEquipo(this.value, this.checked)"> ${eq}</label>`)}
          </fieldset>` : ''}
        </div>
        <div class="cap-sub" id="cfgEquiposResumen">${d.equipos.length} equipo${d.equipos.length === 1 ? '' : 's'} elegido${d.equipos.length === 1 ? '' : 's'}.</div>

        <h3 class="cfg-h3">Variables *</h3>
        <p class="cap-sub cfg-p">Lo que se anota de cada equipo. Un número puede llevar su unidad (psi, °C, A…). Una variable que ya se publicó no se borra: se archiva, para no perder sus lecturas.</p>
        <div class="cfg-campos">${activos.map(({ c, i }, n) => _cfgHtmlCampo(c, i, n, activos.length))}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgAgregarCampo()">+ Agregar variable</button>
        ${archivados.length ? html`<details class="cfg-archivados"><summary>Variables archivadas (${archivados.length})</summary>
          <ul>${archivados.map(({ c, i }) => html`<li>${c.label}${c.unidad ? ` [${c.unidad}]` : ''} <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgRestaurarCampo(${i})">Volver a activar</button></li>`)}</ul></details>` : ''}

        <h3 class="cfg-h3">Vista previa</h3>
        <div class="cfg-vista-previa" id="cfgVistaPrevia" aria-label="Así se ve el formulario"></div>
        ${pie}
      </div></div>`;
}

function _cfgHtmlCampo(c, i, n, total) {
  const opcionesTipo = Object.entries(CFG_TIPOS_CAMPO).map(([v, t]) => html`<option value="${v}"${v === c.tipo ? html.crudo(' selected') : ''}>${t}</option>`);
  const publicado = _cfgEdicion.publicados && _cfgEdicion.publicados.has(c.col);
  return html`
    <div class="cfg-campo" data-campo="${i}">
      <div class="cfg-campo-fila">
        <div class="field cfg-c-nombre"><label for="cfgC${i}_label">Nombre *</label><input id="cfgC${i}_label" maxlength="80" value="${c.label}" data-onchange="_cfgCampoValor(${i}, 'label', this.value)"></div>
        <div class="field cfg-c-tipo"><label for="cfgC${i}_tipo">Tipo</label><select id="cfgC${i}_tipo" data-onchange="_cfgCampoValor(${i}, 'tipo', this.value)">${opcionesTipo}</select></div>
        ${c.tipo === 'numero' ? html`<div class="field cfg-c-unidad"><label for="cfgC${i}_unidad">Unidad</label><input id="cfgC${i}_unidad" maxlength="12" value="${c.unidad}" placeholder="psi" data-onchange="_cfgCampoValor(${i}, 'unidad', this.value)"></div>` : ''}
        <div class="field cfg-c-grupo"><label for="cfgC${i}_grupo">Grupo</label><input id="cfgC${i}_grupo" maxlength="40" value="${c.grupo}" placeholder="Variables" data-onchange="_cfgCampoValor(${i}, 'grupo', this.value)"></div>
      </div>
      ${c.tipo === 'lista' ? html`<div class="field"><label for="cfgC${i}_opciones">Opciones (separadas por coma) *</label><input id="cfgC${i}_opciones" maxlength="600" value="${c.opciones.join(', ')}" placeholder="Alto, Medio, Bajo" data-onchange="_cfgCampoValor(${i}, 'opciones', this.value)"></div>` : ''}
      <div class="cfg-campo-fila cfg-campo-pie">
        <label class="cfg-check"><input type="checkbox"${c.requerido ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'requerido', this.checked)"> Obligatoria</label>
        ${c.tipo === 'numero' ? html`<label class="cfg-check"><input type="checkbox"${c.horometro ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'horometro', this.checked)"> Es el horómetro (pasa a las horas del Plan)</label>` : ''}
        ${c.tipo === 'lista' ? html`<label class="cfg-check"><input type="checkbox"${c.grafica ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'grafica', this.checked)"> Graficar (la primera opción va abajo)</label>` : ''}
        <span class="cfg-campo-botones">
          <button type="button" class="btn btn-ghost btn-sm" aria-label="Subir ${c.label}" data-onclick="cfgMoverCampo(${i}, -1)"${n === 0 ? html.crudo(' disabled') : ''}>↑</button>
          <button type="button" class="btn btn-ghost btn-sm" aria-label="Bajar ${c.label}" data-onclick="cfgMoverCampo(${i}, 1)"${n === total - 1 ? html.crudo(' disabled') : ''}>↓</button>
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgQuitarCampo(${i})">${publicado ? 'Archivar' : 'Quitar'}</button>
        </span>
      </div>
    </div>`;
}

/** Guarda lo escrito en el editor sin volver a pintarlo (no se pierde el foco). */
function _cfgEditarValor(clave, valor) {
  if (!_cfgEdicion) return;
  _cfgEdicion.datos[clave] = valor;
  if (clave === 'pestana' || clave === 'titulo') _cfgPintarVistaPrevia();
}

function _cfgCampoValor(i, clave, valor) {
  const c = _cfgEdicion && _cfgEdicion.datos.campos[i];
  if (!c) return;
  if (clave === 'opciones') valor = String(valor).split(',').map(x => x.trim()).filter(Boolean);
  if (clave === 'horometro' && valor) _cfgEdicion.datos.campos.forEach(x => { x.horometro = false; });
  c[clave] = valor;
  if (clave === 'tipo' || clave === 'horometro') { _cfgRepintarEditor(); return; }
  _cfgPintarVistaPrevia();
}

/** Vuelve a pintar el editor (al cambiar de tipo una variable, moverla…),
 *  sin perder lo escrito en los campos de arriba. */
function _cfgRepintarEditor() {
  const motivo = document.getElementById('cfgMotivo')?.value || '';
  const y = window.scrollY;
  renderCfgFormatos();
  const m = document.getElementById('cfgMotivo');
  if (m) m.value = motivo;
  window.scrollTo(0, y);
}

function _cfgMarcarEquipo(equipo, marcado) {
  const d = _cfgEdicion && _cfgEdicion.datos;
  if (!d) return;
  d.equipos = d.equipos.filter(x => x !== equipo);
  if (marcado) d.equipos.push(equipo);
  const r = document.getElementById('cfgEquiposResumen');
  if (r) r.textContent = `${d.equipos.length} equipo${d.equipos.length === 1 ? '' : 's'} elegido${d.equipos.length === 1 ? '' : 's'}.`;
}

function _cfgFiltrarEquipos(texto) {
  const t = String(texto || '').trim().toLowerCase();
  document.querySelectorAll('#cfgEquipos .cfg-equipo').forEach(l => { l.hidden = !!t && !l.dataset.equipo.includes(t); });
  document.querySelectorAll('#cfgEquipos .cfg-grupo-equipos').forEach(g => { g.hidden = ![...g.querySelectorAll('.cfg-equipo')].some(l => !l.hidden); });
}

function cfgAgregarCampo() {
  const d = _cfgEdicion.datos;
  if (d.campos.length >= CFG_MAX_CAMPOS) { aviso(`Un formato lleva como mucho ${CFG_MAX_CAMPOS} variables.`, 'info'); return; }
  const ultimo = [...d.campos].reverse().find(c => !c.archivado && c.tipo === 'numero');
  d.campos.push({ col: '', label: '', grupo: ultimo ? ultimo.grupo : 'Variables', tipo: 'numero', unidad: '', opciones: [], requerido: false, archivado: false, nueva: true });
  _cfgRepintarEditor();
  const i = d.campos.length - 1;
  document.getElementById(`cfgC${i}_label`)?.focus();
}

function cfgQuitarCampo(i) {
  const d = _cfgEdicion.datos;
  const c = d.campos[i];
  if (!c) return;
  if (_cfgEdicion.publicados && _cfgEdicion.publicados.has(c.col)) c.archivado = true;
  else d.campos.splice(i, 1);
  _cfgRepintarEditor();
}

function cfgRestaurarCampo(i) {
  const c = _cfgEdicion.datos.campos[i];
  if (c) c.archivado = false;
  _cfgRepintarEditor();
}

/** Sube o baja una variable entre las activas (las archivadas no cuentan). */
function cfgMoverCampo(i, paso) {
  const campos = _cfgEdicion.datos.campos;
  const activos = campos.map((c, k) => k).filter(k => !campos[k].archivado);
  const pos = activos.indexOf(i);
  const destino = activos[pos + paso];
  if (pos < 0 || destino === undefined) return;
  [campos[i], campos[destino]] = [campos[destino], campos[i]];
  _cfgRepintarEditor();
}

/** La vista previa: el formulario tal como saldrá en Reportes. */
function _cfgPintarVistaPrevia() {
  const cont = document.getElementById('cfgVistaPrevia');
  if (!cont || !_cfgEdicion || _cfgEdicion.tipo !== 'formato') return;
  const d = _cfgEdicion.datos;
  const campos = d.campos.filter(c => !c.archivado && _cfgTexto(c.label, 80)).map(c => _cfgCampoMotor({ ...c, col: c.col || 'Nueva', grupo: _cfgTexto(c.grupo, 40) || 'Variables',
    opciones: c.tipo === 'lista' ? (c.opciones.length ? c.opciones : ['(sin opciones)']) : c.opciones, label: _cfgTexto(c.label, 80) }));
  cont.innerHTML = campos.length
    ? `<div class="cfg-vp-titulo">${esc(_cfgTexto(d.titulo, 60) || 'Formato sin nombre')}</div>` + _htmlCamposReporteCompresor(null, campos.map((c, k) => ({ ...c, id: 'vp' + k })), 'cfgvp')
    : '<div class="cap-sub">Agrega al menos una variable.</div>';
  cont.querySelectorAll('input, select, textarea').forEach(el => { el.disabled = true; });
}

/** Columnas que ya usa la hoja de la pestaña (todos sus formatos, también
 *  las variables archivadas): una variable nueva nunca cae en una de ellas. */
function _cfgColumnasUsadas(sede, clavePestana, sinId) {
  const p = _pestanasFormatosDe(sede).find(x => x.key === clavePestana) || _cfgPestanasParaEditar(sede).find(x => x.key === clavePestana);
  const usadas = new Set(['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Equipo', 'Formato', 'RegistradoPor', 'FechaRegistro', 'Estado']);
  (p && p.formatos || []).forEach(id => (FORMATOS_EQUIPOS[id]?.campos || []).forEach(c => usadas.add(c.col)));
  _cfgDe(sede).publicada.filter(x => x.Tipo === 'formato' && x.Datos.pestana === clavePestana && x.Id !== sinId)
    .forEach(x => x.Datos.campos.forEach(c => usadas.add(c.col)));
  return usadas;
}

/** Revisa lo que se armó y lo deja listo para guardar, o devuelve el error. */
function _cfgPrepararFormato(sede, e) {
  const d = e.datos;
  const titulo = _cfgTexto(d.titulo, 60);
  if (!titulo) return { error: 'Escribe el nombre del formato.' };
  const pestanas = _cfgPestanasParaEditar(sede);
  const p = pestanas.find(x => x.key === d.pestana);
  if (!p) return { error: 'Elige la pestaña de Reportes (si no hay, crea una primero).' };
  if (!d.equipos.length) return { error: 'Elige al menos un equipo.' };
  // Un equipo va en un solo formato de la pestaña.
  const otros = _cfgFormatosParaEditar(sede, p).filter(f => !f.archivado && (f.item ? f.item.Id !== e.id : f.idBase !== d.base));
  if (otros.some(f => _cfgTexto(f.datos.titulo, 60).toLowerCase() === titulo.toLowerCase())) return { error: `Ya hay un formato "${titulo}" en esa pestaña.` };
  for (const eq of d.equipos) {
    const en = otros.find(f => f.datos.equipos.includes(eq));
    if (en) return { error: `${eq} ya está en el formato "${en.datos.titulo}" de esta pestaña.` };
  }
  const activos = d.campos.filter(c => !c.archivado);
  if (!activos.length) return { error: 'El formato necesita al menos una variable.' };
  const nombres = new Set();
  for (const c of activos) {
    const label = _cfgTexto(c.label, 80);
    if (!label) return { error: 'Cada variable necesita su nombre.' };
    const clave = (label + '|' + (c.tipo === 'numero' ? _cfgTexto(c.unidad, 12) : '')).toLowerCase();
    if (nombres.has(clave)) return { error: `Hay dos variables "${label}".` };
    nombres.add(clave);
    if (c.tipo === 'lista' && _cfgListaTextos(c.opciones, 40, 30).length < 2) return { error: `La lista "${label}" necesita al menos dos opciones.` };
  }
  // Las variables nuevas reciben su columna (una que la hoja no use).
  const usadas = _cfgColumnasUsadas(sede, d.pestana, e.id);
  d.campos.forEach(c => { if (c.col && !c.nueva) usadas.add(c.col); });
  const campos = d.campos.map(c => {
    if (c.col && !c.nueva) return c;
    const raiz = (d.prefijo + (_cfgPascal(c.label, 30) || 'Variable')).slice(0, 40);
    let col = raiz, n = 2;
    while (usadas.has(col)) col = raiz + (n++);
    usadas.add(col);
    const resto = { ...c, col };
    delete resto.nueva;
    return resto;
  });
  const datos = _cfgValidarFormato({ ...d, titulo, campos });
  if (!datos) return { error: 'Revisa el formato: falta algún dato.' };
  return { datos };
}

function _cfgPrepararPestana(sede, e) {
  const d = e.datos;
  const label = _cfgTexto(d.label, 30);
  if (!label) return { error: 'Escribe el nombre corto de la pestaña.' };
  const todas = _cfgPestanasParaEditar(sede).filter(p => p.item ? p.item.Id !== e.id : true);
  if (todas.some(p => p.label.toLowerCase() === label.toLowerCase())) return { error: `Ya hay una pestaña "${label}".` };
  let hoja = d.hoja, codigo = d.codigo;
  if (!hoja) {
    // Al crearla se fijan su pestaña en la hoja y el prefijo de sus códigos:
    // no cambian aunque después se cambie el nombre.
    const hojas = new Set(_pestanasFormatosDe(sede).map(p => p.hoja).concat(_cfgDe(sede).publicada.filter(x => x.Tipo === 'pestana').map(x => x.Datos.hoja)).map(h => h.toLowerCase()));
    const raiz = 'Lecturas' + (_cfgPascal(label, 30) || 'Nuevas');
    hoja = raiz; let n = 2;
    while (hojas.has(hoja.toLowerCase())) hoja = raiz + (n++);
    const codigos = new Set(_pestanasFormatosDe(sede).map(p => p.codigo).concat(_cfgDe(sede).publicada.filter(x => x.Tipo === 'pestana').map(x => x.Datos.codigo)));
    const letras = ('L' + _cfgPascal(label, 30).replace(/[^A-Za-z]/g, '').toUpperCase() + 'XX');
    codigo = letras.slice(0, 3);
    for (let k = 3; codigos.has(codigo) && k < letras.length; k++) codigo = letras.slice(0, 2) + letras[k];
    for (let k = 0; codigos.has(codigo) && k < 26; k++) codigo = 'L' + String.fromCharCode(65 + k) + 'Z';
  }
  const datos = _cfgValidarPestana({ label, titulo: _cfgTexto(d.titulo, 80) || 'Lectura de ' + label, hoja, codigo });
  return datos ? { datos } : { error: 'Revisa la pestaña: falta algún dato.' };
}

async function cfgGuardarEdicion() {
  const e = _cfgEdicion;
  if (!e) return;
  const sede = operacionActual;
  const msg = document.getElementById('cfgEditorMsg');
  const boton = document.getElementById('cfgBtnGuardar');
  msg.style.color = 'var(--danger)';
  const listo = e.tipo === 'pestana' ? _cfgPrepararPestana(sede, e) : _cfgPrepararFormato(sede, e);
  if (listo.error) { msg.textContent = listo.error; return; }
  const motivo = document.getElementById('cfgMotivo')?.value || '';
  if (!esAdmin() && !_cfgTexto(motivo, 300)) { msg.textContent = 'Cuenta en una línea por qué el cambio: lo ve quien lo revisa.'; return; }
  boton.disabled = true; msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    const accion = e.nuevo ? 'crear' : e.volverActivo ? 'activar' : 'editar';
    const r = await _cfgGuardarCambio(sede, { Id: e.id, Tipo: e.tipo, Datos: listo.datos }, { accion, versionBase: e.versionBase, motivo });
    _cfgEdicion = null;
    renderConfiguracion();
    aviso(r.publicado ? `Publicado (versión ${r.version}). Ya se ve en Reportes.` : `Quedó como propuesta ${r.codigo}: un administrador la revisa.`, 'exito');
  } catch (err) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo guardar: ' + err.message;
    boton.disabled = false;
  }
}

/** Archivar (o volver a activar) un elemento. Archivar la versión de la app
 *  de un formato del sistema lo deja como era. */
async function cfgArchivar(id) {
  const sede = operacionActual;
  const item = _cfgItem(sede, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  const archivar = item.Estado !== 'Archivado';
  const esBase = item.Tipo === 'formato' && item.Datos.base;
  const titulo = archivar ? (esBase ? `¿Volver al formato original de "${item.Nombre}"?` : `¿Archivar "${item.Nombre}"?`) : `¿Volver a activar "${item.Nombre}"?`;
  const texto = archivar
    ? (esBase ? 'Los cambios hechos en la app dejan de aplicarse; quedan en el historial.' : item.Tipo === 'pestana'
      ? 'La pestaña sale de Reportes y de Variables. Sus lecturas no se borran.' : 'El formato sale de Reportes. Sus lecturas no se borran.')
    : 'Vuelve a salir en Reportes.';
  if (!(await confirmarAccion({ titulo, texto: texto + (esAdmin() ? '' : ' Queda como propuesta hasta que un administrador la apruebe.'), aceptar: archivar ? 'Archivar' : 'Activar', peligro: archivar }))) return;
  try {
    const r = await _cfgGuardarCambio(sede, { Id: id, Tipo: item.Tipo, Datos: item.Datos, Estado: archivar ? 'Archivado' : 'Activo' },
      { accion: archivar ? 'archivar' : 'activar', versionBase: item.Version, motivo: '' });
    renderConfiguracion();
    aviso(r.publicado ? (archivar ? 'Archivado.' : 'Activado de nuevo.') : `Quedó como propuesta ${r.codigo}.`, 'exito');
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}

/* ── Por aprobar / Mis propuestas ── */

/** Lo que cambia una propuesta respecto a lo publicado, en frases cortas. */
function _cfgCambios(tipo, antes, despues, accion) {
  if (accion === 'archivar') return [tipo === 'formato' && despues.base ? 'Volver al formato original del sistema.' : 'Archivarlo (sale de Reportes; los datos no se borran).'];
  if (accion === 'activar' && antes && JSON.stringify(antes) === JSON.stringify(despues)) return ['Volver a activarlo.'];
  if (!antes) {
    if (tipo === 'pestana') return [`Pestaña nueva "${despues.label}" (${despues.titulo}).`];
    return [`Formato nuevo con ${despues.campos.filter(c => !c.archivado).length} variables para ${despues.equipos.join(', ')}.`];
  }
  const cambios = [];
  if (tipo === 'pestana') {
    if (antes.label !== despues.label) cambios.push(`Nombre: "${antes.label}" → "${despues.label}".`);
    if (antes.titulo !== despues.titulo) cambios.push(`Título: "${antes.titulo}" → "${despues.titulo}".`);
    return cambios.length ? cambios : ['Sin cambios.'];
  }
  if (antes.titulo !== despues.titulo) cambios.push(`Nombre: "${antes.titulo}" → "${despues.titulo}".`);
  const mas = despues.equipos.filter(x => !antes.equipos.includes(x)), menos = antes.equipos.filter(x => !despues.equipos.includes(x));
  if (mas.length) cambios.push('Equipos que entran: ' + mas.join(', ') + '.');
  if (menos.length) cambios.push('Equipos que salen: ' + menos.join(', ') + '.');
  const nombre = c => c.label + (c.unidad ? ` [${c.unidad}]` : '');
  const porCol = new Map(antes.campos.map(c => [c.col, c]));
  despues.campos.forEach(c => {
    const a = porCol.get(c.col);
    if (!a) { if (!c.archivado) cambios.push(`Variable nueva: ${nombre(c)} (${CFG_TIPOS_CAMPO[c.tipo]}${c.requerido ? ', obligatoria' : ''}).`); return; }
    if (!a.archivado && c.archivado) { cambios.push(`Se archiva: ${nombre(a)}.`); return; }
    if (a.archivado && !c.archivado) cambios.push(`Vuelve: ${nombre(c)}.`);
    const dif = [];
    if (nombre(a) !== nombre(c)) dif.push(`"${nombre(a)}" → "${nombre(c)}"`);
    if (a.tipo !== c.tipo) dif.push(`tipo ${CFG_TIPOS_CAMPO[a.tipo]} → ${CFG_TIPOS_CAMPO[c.tipo]}`);
    if (a.opciones.join('|') !== c.opciones.join('|')) dif.push(`opciones: ${c.opciones.join(', ') || '—'}`);
    if (a.requerido !== c.requerido) dif.push(c.requerido ? 'pasa a obligatoria' : 'deja de ser obligatoria');
    if (a.grupo !== c.grupo) dif.push(`grupo "${c.grupo}"`);
    if (a.horometro !== c.horometro) dif.push(c.horometro ? 'pasa a ser el horómetro' : 'deja de ser el horómetro');
    if (a.grafica !== c.grafica) dif.push(c.grafica ? 'se grafica' : 'no se grafica');
    if (dif.length) cambios.push(`${nombre(a)}: ${dif.join('; ')}.`);
  });
  const comunes = despues.campos.filter(c => !c.archivado && porCol.has(c.col) && !porCol.get(c.col).archivado).map(c => c.col);
  const ordenAntes = antes.campos.filter(c => comunes.includes(c.col)).map(c => c.col);
  if (comunes.join('|') !== ordenAntes.join('|')) cambios.push('Cambia el orden de las variables.');
  return cambios.length ? cambios : ['Sin cambios en lo que se ve.'];
}

/** Lo que había publicado antes de una propuesta (para comparar). */
function _cfgDatosAntes(sede, prop) {
  const item = _cfgItem(sede, prop.Id);
  if (item) return item.Datos;
  if (prop.Tipo === 'formato' && prop.Datos.base) return _cfgDesdeFormatoCodigo(prop.Datos.base, prop.Datos.pestana);
  return null;
}

let _cfgRevisando = null; // código de la propuesta abierta

function renderCfgPropuestas() {
  const cont = document.getElementById('cfgAprobar');
  if (!cont) return;
  const sede = operacionActual;
  const yo = _cfgUsuario();
  const todas = _cfgDe(sede).propuestas.slice().sort((a, b) => String(b.Fecha).localeCompare(String(a.Fecha)));
  const lista = esAdmin() ? todas : todas.filter(p => p.Por === yo);
  const pendientes = lista.filter(p => p.EstadoPropuesta === 'Pendiente');
  const revisadas = lista.filter(p => p.EstadoPropuesta !== 'Pendiente').slice(0, 30);
  const fila = p => {
    const abierta = _cfgRevisando === p.Codigo;
    const cambios = _cfgCambios(p.Tipo, _cfgDatosAntes(sede, p), p.Datos, p.Accion);
    const desfasada = p.EstadoPropuesta === 'Pendiente' && (_cfgItem(sede, p.Id)?.Version || 0) !== p.VersionBase;
    return html`
      <div class="card mb-16 cfg-propuesta">
        <div class="card-body relleno-14">
          <div class="cfg-prop-cabeza">
            <span><b>${p.Codigo}</b> · ${CFG_ACCIONES[p.Accion]} ${CFG_TIPOS[p.Tipo].toLowerCase()} <b>${p.Nombre}</b></span>
            <span class="cfg-chip ${p.EstadoPropuesta === 'Pendiente' ? 'cfg-chip-pendiente' : p.EstadoPropuesta === 'Aprobada' ? 'cfg-chip-app' : 'cfg-chip-archivado'}">${p.EstadoPropuesta}</span>
          </div>
          <div class="cap-sub">Propuesta por ${p.Por} el ${fmtFecha(p.Fecha)}${p.Motivo ? html` · "${p.Motivo}"` : ''}</div>
          ${p.EstadoPropuesta !== 'Pendiente' && (p.RevisadoPor || p.Nota) ? html`<div class="cap-sub">${p.EstadoPropuesta} por ${p.RevisadoPor || '—'}${p.FechaRevision ? ' el ' + fmtFecha(p.FechaRevision) : ''}${p.Nota ? html` · "${p.Nota}"` : ''}</div>` : ''}
          <ul class="cfg-cambios">${cambios.map(c => html`<li>${c}</li>`)}</ul>
          ${desfasada ? html`<div class="cfg-aviso">Se hizo sobre otra versión: mientras tanto se publicó un cambio. Al aprobarla, revisa que no deshaga ese cambio.</div>` : ''}
          ${abierta && p.Tipo === 'formato' ? html`<div class="cfg-vista-previa" id="cfgVistaPropuesta"></div>` : ''}
          ${p.EstadoPropuesta === 'Pendiente' ? html`<div class="cfg-acciones">
            ${p.Tipo === 'formato' ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgVerPropuesta(${html.arg(p.Codigo)})">${abierta ? 'Ocultar vista previa' : 'Ver cómo queda'}</button>` : ''}
            ${esAdmin() ? html`<button type="button" class="btn btn-primary btn-sm" data-onclick="cfgAprobarPropuesta(${html.arg(p.Codigo)})">Aprobar y publicar</button>
              <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgRechazarPropuesta(${html.arg(p.Codigo)})">Rechazar</button>` : ''}
            ${p.Por === yo && !esAdmin() ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgRetirarPropuesta(${html.arg(p.Codigo)})">Retirar</button>` : ''}
          </div>` : ''}
        </div>
      </div>`;
  };
  cont.innerHTML = String(html`
    <h3 class="cfg-h3">${esAdmin() ? 'Esperan tu aprobación' : 'Pendientes'} (${pendientes.length})</h3>
    ${pendientes.length ? pendientes.map(fila) : html`<div class="cap-sub mb-16">${esAdmin() ? 'No hay cambios por aprobar.' : 'No tienes propuestas pendientes.'}</div>`}
    ${revisadas.length ? html`<h3 class="cfg-h3">Revisadas</h3>${revisadas.map(fila)}` : ''}`);
  if (_cfgRevisando) {
    const p = lista.find(x => x.Codigo === _cfgRevisando);
    const v = document.getElementById('cfgVistaPropuesta');
    if (p && v) {
      v.innerHTML = _htmlCamposReporteCompresor(null, p.Datos.campos.filter(c => !c.archivado).map(_cfgCampoMotor).map((c, k) => ({ ...c, id: 'pp' + k })), 'cfgpp');
      v.querySelectorAll('input, select, textarea').forEach(el => { el.disabled = true; });
    }
  }
}

function cfgVerPropuesta(codigo) {
  _cfgRevisando = _cfgRevisando === codigo ? null : codigo;
  renderCfgPropuestas();
}

async function cfgAprobarPropuesta(codigo) {
  if (!esAdmin()) return;
  const sede = operacionActual;
  const p = _cfgDe(sede).propuestas.find(x => x.Codigo === codigo);
  if (!p || p.EstadoPropuesta !== 'Pendiente') return;
  const vigente = _cfgItem(sede, p.Id)?.Version || 0;
  const desfasada = vigente !== p.VersionBase;
  if (!(await confirmarAccion({ titulo: `¿Aprobar y publicar ${codigo}?`,
    texto: (desfasada ? 'Se hizo sobre otra versión: lo que se publicó después se reemplaza con esta propuesta. ' : '') + 'Se aplica de inmediato en Reportes.',
    aceptar: 'Aprobar y publicar' }))) return;
  try {
    const estado = p.Accion === 'archivar' ? 'Archivado' : 'Activo';
    await _cfgPublicar(sede, { Id: p.Id, Tipo: p.Tipo, Datos: p.Datos, Estado: estado },
      { accion: p.Accion, versionBase: vigente, por: p.Por, aprobadoPor: _cfgUsuario(), motivo: p.Motivo });
    await _cfgMarcarPropuesta(sede, codigo, { Estado: 'Aprobada', RevisadoPor: _cfgUsuario(), FechaRevision: new Date().toISOString() });
    renderConfiguracion();
    aviso(`${codigo} quedó publicada.`, 'exito');
  } catch (err) {
    aviso('No se pudo aprobar: ' + err.message, 'error');
  }
}

async function cfgRechazarPropuesta(codigo) {
  if (!esAdmin()) return;
  const datos = await pedirDatos({ titulo: `¿Rechazar ${codigo}?`, texto: 'Quien la propuso ve el motivo en "Mis propuestas".', aceptar: 'Rechazar', peligro: true,
    campos: [{ nombre: 'nota', etiqueta: 'Motivo', placeholder: 'Por qué no se publica', requerido: true }] });
  if (!datos) return;
  const nota = datos.nota;
  try {
    await _cfgMarcarPropuesta(operacionActual, codigo, { Estado: 'Rechazada', RevisadoPor: _cfgUsuario(), FechaRevision: new Date().toISOString(), Nota: _cfgTexto(nota, 300) });
    renderConfiguracion();
    aviso(`${codigo} quedó rechazada.`, 'exito');
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}

async function cfgRetirarPropuesta(codigo) {
  if (!(await confirmarAccion({ titulo: `¿Retirar ${codigo}?`, texto: 'Deja de esperar aprobación. Puedes hacer otra cuando quieras.', aceptar: 'Retirar' }))) return;
  try {
    await _cfgMarcarPropuesta(operacionActual, codigo, { Estado: 'Retirada', FechaRevision: new Date().toISOString() });
    renderConfiguracion();
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}

/* ── Historial ── */

var _cfgHistorialCache = {}; // sede → filas

async function renderCfgHistorial() {
  const cont = document.getElementById('cfgHistorial');
  if (!cont) return;
  const sede = operacionActual;
  if (!_cfgHistorialCache[sede]) {
    cont.innerHTML = '<div class="cap-sub">Cargando el historial…</div>';
    try {
      _cfgHistorialCache[sede] = (await _cfgLeerHoja(CFG_HOJA_HISTORIAL)).map(f => {
        const it = _cfgParsear(f);
        return it ? { ...it, Accion: Object.prototype.hasOwnProperty.call(CFG_ACCIONES, f.Accion) ? f.Accion : 'editar', Estado: f.Estado === 'Archivado' ? 'Archivado' : 'Activo',
          AprobadoPor: _cfgTexto(f.AprobadoPor, 80), Motivo: _cfgTexto(f.Motivo, 300) } : null;
      }).filter(Boolean);
    } catch (e) {
      cont.innerHTML = String(html`<div class="mensaje-error">No se pudo leer el historial: ${e.message}</div>`);
      return;
    }
  }
  if (sede !== operacionActual) return;
  const filas = _cfgHistorialCache[sede].slice().sort((a, b) => String(b.Fecha).localeCompare(String(a.Fecha)));
  const vigente = id => _cfgItem(sede, id)?.Version;
  cont.innerHTML = String(filas.length ? html`
    <p class="cap-sub cfg-p">Cada versión publicada, la más reciente arriba. ${esAdmin() ? '"Volver a esta versión" publica una versión nueva igual a esa (no borra nada).' : ''}</p>
    <div class="desplazable"><table class="tabla-datos cfg-tabla">
      <thead><tr><th>Fecha</th><th>Qué</th><th>Versión</th><th>Cambio</th><th>Hecho por</th><th>Publicado por</th>${esAdmin() ? html`<th class="cfg-der">Acciones</th>` : ''}</tr></thead>
      <tbody>${filas.map(f => html`<tr>
        <td class="cfg-nowrap">${fmtFecha(f.Fecha)}</td>
        <td><span class="cfg-sub">${CFG_TIPOS[f.Tipo]}</span><br><b>${f.Nombre}</b></td>
        <td>v${f.Version}${vigente(f.Id) === f.Version ? html` <span class="cfg-chip cfg-chip-app">vigente</span>` : ''}</td>
        <td>${CFG_ACCIONES[f.Accion]}${f.Estado === 'Archivado' ? ' (archivado)' : ''}${f.Motivo ? html`<br><span class="cfg-sub">"${f.Motivo}"</span>` : ''}</td>
        <td>${f.Por || '—'}</td><td>${f.AprobadoPor || '—'}</td>
        ${esAdmin() ? html`<td class="cfg-der">${vigente(f.Id) !== f.Version ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgVolverAVersion(${html.arg(f.Id)}, ${f.Version})">Volver a esta versión</button>` : ''}</td>` : ''}
      </tr>`)}</tbody></table></div>`
    : html`<div class="cap-sub">Todavía no se ha publicado nada en esta operación.</div>`);
}

async function cfgVolverAVersion(id, version) {
  if (!esAdmin()) return;
  const sede = operacionActual;
  const f = (_cfgHistorialCache[sede] || []).find(x => x.Id === id && x.Version === Number(version));
  if (!f) return;
  if (!(await confirmarAccion({ titulo: `¿Volver a la versión ${f.Version} de "${f.Nombre}"?`, texto: 'Se publica como una versión nueva, igual a esa. Se aplica de inmediato.', aceptar: 'Volver a esa versión' }))) return;
  try {
    const actual = _cfgItem(sede, id);
    await _cfgPublicar(sede, { Id: id, Tipo: f.Tipo, Datos: f.Datos, Estado: f.Estado }, {
      accion: 'editar', versionBase: actual ? actual.Version : 0, motivo: `Vuelve a la versión ${f.Version}` });
    delete _cfgHistorialCache[sede];
    renderCfgHistorial();
    aviso('Listo: quedó como la versión ' + f.Version + '.', 'exito');
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}
