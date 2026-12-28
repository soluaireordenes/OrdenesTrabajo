// Configuración de la operación: lo que el equipo arma desde la app.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CONFIGURACIÓN DE LA OPERACIÓN

   Lo que el equipo arma desde la app, sin tocar el código: las pestañas y
   los formatos de lectura de Reportes (qué variables lleva cada equipo),
   las listas que se pueden ampliar (tipos de orden, unidades y documentos
   del inventario) y las plantillas de órdenes de trabajo.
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
// Desde, DatosProximos y EstadoProximo: un cambio programado (entra en
// vigor en esa fecha; hasta entonces rige Datos). Nota y Cambios: lo que se
// les cuenta a los técnicos en Reportes (notas de versión).
const CFG_COLS_PUBLICADA = ['Id', 'Tipo', 'Nombre', 'Version', 'Datos', 'Estado', 'Por', 'Fecha', 'Desde', 'DatosProximos', 'EstadoProximo', 'Nota', 'Cambios'];
const CFG_COLS_PROPUESTAS = ['Codigo', 'Id', 'Tipo', 'Nombre', 'Accion', 'Datos', 'VersionBase', 'Motivo', 'Estado', 'Por', 'Fecha', 'RevisadoPor', 'FechaRevision', 'Nota', 'Aprobaciones'];
const CFG_COLS_HISTORIAL = ['Id', 'Version', 'Tipo', 'Nombre', 'Accion', 'Estado', 'Datos', 'Por', 'AprobadoPor', 'Motivo', 'Fecha', 'Desde'];
const CFG_TIPOS = { pestana: 'Pestaña de lecturas', formato: 'Formato de lectura', lista: 'Lista', plantilla: 'Plantilla de orden', alerta: 'Alerta por correo', variable: 'Variable de la biblioteca',
  regla: 'Regla automática', sla: 'Tiempos de atención', cierre: 'Requisitos para cerrar', activos: 'Árbol de activos', fallas: 'Catálogo de fallas',
  pdf: 'Diseño del PDF', kpi: 'Indicador', permisos: 'Permisos y aprobación' };
const CFG_CONDICIONES = { menor: 'Menor que', mayor: 'Mayor que', fuera: 'Fuera del rango', igual: 'Queda en' };
const CFG_RE_CORREO = /^[^\s@<>,;"'()]+@[^\s@<>,;"'()]+\.[A-Za-z]{2,}$/;
const CFG_PRIORIDADES = ['Media', 'Alta', 'Urgente', 'Baja'];
// Las listas que el equipo puede ampliar. Sus valores del sistema no se
// tocan (de ellos dependen filtros, gráficas e informes): solo se agregan
// otros, y uno agregado que ya no se use se archiva (las órdenes y
// movimientos viejos lo conservan). "nuevos": la lista para crear, donde
// lo archivado ya no sale.
const LISTAS_EDITABLES = {
  tiposOrden: { titulo: 'Tipos de orden de trabajo', ayuda: 'Los de "Tipo de mantenimiento" al crear o editar una orden, sus filtros y las gráficas del Dashboard.',
    selects: [{ id: 'f_tipo', nuevos: true }, { id: 'e_tipo' }, { id: 'filtroPendTipo' }, { id: 'filtroRealTipo' }, { id: 'filtroTipo' }] },
  unidadesInventario: { titulo: 'Unidades del inventario', ayuda: 'La unidad de cada producto del inventario.', selects: [{ id: 'invp_unidad' }] },
  documentosInventario: { titulo: 'Documentos de entrada al inventario', ayuda: 'El documento que respalda un ingreso al inventario.', selects: [{ id: 'invm_tipoDocumento' }] },
};
/** Los valores del sistema de una lista: los que trae su primera lista en pantalla. */
function _cfgBaseLista(clave) {
  const sel = document.getElementById(LISTAS_EDITABLES[clave].selects[0].id);
  return sel ? [...sel.options].filter(o => o.value && !o.dataset.cfg).map(o => o.value) : [];
}
const CFG_ACCIONES = { crear: 'Crear', editar: 'Cambiar', archivar: 'Archivar', activar: 'Volver a activar' };
const CFG_TIPOS_CAMPO = { numero: 'Número', lista: 'Lista de opciones', sino: 'Sí / No', estado: 'Estado del equipo', texto: 'Texto', calculado: 'Cálculo (de otras dos)' };
// Los cálculos de una variable calculada: siempre entre dos variables
// numéricas del mismo formato, elegidas de una lista (nunca una fórmula
// escrita: no hay código que ejecutar).
const CFG_OPERACIONES = { resta: 'A − B (diferencia)', suma: 'A + B', multiplicacion: 'A × B', division: 'A ÷ B', promedio: 'Promedio de A y B', porcentaje: 'A como % de B' };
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

const _cfgNumONulo = v => (v === '' || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v));

/** Un par desde/hasta: los dos números o nulos, y al revés no vale. */
function _cfgPar(a, b) {
  let min = _cfgNumONulo(a), max = _cfgNumONulo(b);
  if (min !== null && max !== null && min > max) { min = null; max = null; }
  return [min, max];
}

function _cfgValidarCampo(c) {
  if (!c || typeof c !== 'object' || !CFG_RE_COL.test(String(c.col || ''))) return null;
  const tipo = Object.prototype.hasOwnProperty.call(CFG_TIPOS_CAMPO, c.tipo) ? c.tipo : 'numero';
  const label = _cfgTexto(c.label, 80);
  if (!label) return null;
  const campo = { col: String(c.col), label, grupo: _cfgTexto(c.grupo, 40) || 'Variables', tipo,
    ..._cfgPartesNumericas(c, tipo),
    opciones: tipo === 'lista' ? _cfgListaTextos(c.opciones, 40, 30) : [],
    requerido: tipo !== 'calculado' && c.requerido === true, archivado: c.archivado === true,
    grafica: tipo === 'lista' && c.grafica === true,
    ayuda: _cfgTexto(c.ayuda, 150), ref: /^cfg-[a-z0-9]{6,16}$/.test(String(c.ref || '')) ? String(c.ref) : '',
    mostrarSi: _cfgCondicionDe(c), formula: tipo === 'calculado' ? _cfgFormulaDe(c) : null };
  if (tipo === 'lista' && campo.opciones.length < 2) return null;
  if (tipo === 'calculado' && !campo.formula) return null;
  return campo;
}

/** Lo numérico de una variable (número o cálculo): unidad, rango normal
 *  (lo de afuera se marca en rojo, se pregunta al guardar y se dibuja en
 *  Variables), límites duros (lo de afuera no se deja guardar), decimales
 *  y, contra la lectura anterior del mismo equipo, si puede bajar (un
 *  horómetro, un contador) y cuánto puede cambiar sin preguntar. */
function _cfgPartesNumericas(c, tipo) {
  const numero = tipo === 'numero', esNum = numero || tipo === 'calculado';
  const [min, max] = esNum ? _cfgPar(c.min, c.max) : [null, null];
  const [minDuro, maxDuro] = esNum ? _cfgPar(c.minDuro, c.maxDuro) : [null, null];
  const dec = Number(c.decimales);
  const hayDec = esNum && c.decimales !== '' && c.decimales !== null && c.decimales !== undefined && Number.isInteger(dec) && dec >= 0 && dec <= 4;
  const decimales = hayDec ? dec : null;
  const salto = _cfgNumONulo(c.saltoMax);
  return { min, max, minDuro, maxDuro, decimales, unidad: esNum ? _cfgTexto(c.unidad, 12).replace(/[[\]]/g, '') : '',
    horometro: numero && c.horometro === true, entero: numero && (c.entero === true || c.horometro === true || decimales === 0),
    noBaja: numero && c.noBaja === true, saltoMax: numero && salto !== null && salto > 0 && salto <= 1000 ? salto : null };
}

/** "Mostrar solo si": la variable de la que depende y sus valores. */
function _cfgCondicionDe(c) {
  const m = c.mostrarSi;
  if (!m || !CFG_RE_COL.test(String(m.col || ''))) return null;
  const valores = _cfgListaTextos(m.valores, 40, 30);
  return valores.length ? { col: String(m.col), valores } : null;
}

/** El cálculo de una variable calculada (una operación entre dos variables). */
function _cfgFormulaDe(c) {
  const f = c.formula;
  if (!f || !Object.prototype.hasOwnProperty.call(CFG_OPERACIONES, f.op) || !CFG_RE_COL.test(String(f.a || '')) || !CFG_RE_COL.test(String(f.b || ''))) return null;
  return { op: f.op, a: String(f.a), b: String(f.b) };
}

/** Las opciones de una variable de lista, Sí/No o estado ([] si no es de elegir). */
function _cfgOpcionesDeCampo(c) {
  if (c.tipo === 'lista') return c.opciones;
  if (c.tipo === 'sino') return SI_NO_LECTURA;
  if (c.tipo === 'estado') return ESTADOS_EQUIPO_LECTURA;
  return [];
}

/** Lo que una variable usa de otras (su condición y su cálculo) tiene que
 *  existir en el formato: si no, se quita (la variable queda sin condición;
 *  un cálculo sin sus dos variables no queda). Un cálculo solo usa números
 *  o cálculos de más arriba: así nunca da vueltas. */
function _cfgRevisarReferencias(campos) {
  const porCol = new Map(campos.map(c => [c.col, c]));
  campos.forEach((c, i) => {
    if (c.mostrarSi) {
      const ctl = porCol.get(c.mostrarSi.col);
      const opciones = ctl && ctl !== c ? _cfgOpcionesDeCampo(ctl) : [];
      const valores = c.mostrarSi.valores.filter(v => opciones.includes(v));
      c.mostrarSi = valores.length ? { col: c.mostrarSi.col, valores } : null;
    }
    if (c.formula) {
      const sirve = k => { const x = porCol.get(k); return !!x && x !== c && (x.tipo === 'numero' || (x.tipo === 'calculado' && campos.indexOf(x) < i)); };
      if (!sirve(c.formula.a) || !sirve(c.formula.b)) c.formula = null;
    }
  });
  return campos.filter(c => c.tipo !== 'calculado' || c.formula);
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
  const campos = _cfgRevisarReferencias((Array.isArray(d.campos) ? d.campos : []).slice(0, CFG_MAX_CAMPOS).map(_cfgValidarCampo)
    .filter(c => c && !cols.has(c.col) && cols.add(c.col)));
  if (!equipos.length || !campos.some(c => !c.archivado)) return null;
  return { titulo, pestana, base, prefijo, equipos, campos };
}

function _cfgValidarLista(d) {
  if (!d || typeof d !== 'object' || !Object.prototype.hasOwnProperty.call(LISTAS_EDITABLES, d.lista)) return null;
  const base = new Set(_cfgBaseLista(d.lista).map(x => x.toLowerCase()));
  const valores = _cfgListaTextos(d.valores, 40, 40).filter(v => !base.has(v.toLowerCase()));
  const activos = new Set(valores.map(v => v.toLowerCase()));
  const archivados = _cfgListaTextos(d.archivados, 40, 80).filter(v => !base.has(v.toLowerCase()) && !activos.has(v.toLowerCase()));
  return { lista: d.lista, valores, archivados };
}

function _cfgValidarPlantilla(d) {
  if (!d || typeof d !== 'object') return null;
  const nombre = _cfgTexto(d.nombre, 60);
  const tareas = (Array.isArray(d.tareas) ? d.tareas : []).map(t => _cfgTexto(t, 200)).filter(Boolean).slice(0, 60);
  if (!nombre || !tareas.length) return null;
  return { nombre, descripcion: _cfgTexto(d.descripcion, 200), tipo: _cfgTexto(d.tipo, 40),
    prioridad: CFG_PRIORIDADES.includes(d.prioridad) ? d.prioridad : 'Media', equipos: _cfgListaTextos(d.equipos, 60, 300),
    tareas, observaciones: String(d.observaciones ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 500) };
}

/** Una alerta por correo: cuando una lectura de una pestaña de lecturas
 *  cumple la condición, el script de avisos (avisos-lecturas-apps-script.gs)
 *  manda un correo con el enlace para crear la orden de trabajo. */
function _cfgValidarAlerta(d) {
  if (!d || typeof d !== 'object') return null;
  const nombre = _cfgTexto(d.nombre, 60);
  const hoja = String(d.hoja || '');
  const pestana = String(d.pestana || '');
  const col = String(d.col || '');
  const tipoCampo = d.tipoCampo === 'lista' ? 'lista' : 'numero';
  const condicion = Object.prototype.hasOwnProperty.call(CFG_CONDICIONES, d.condicion) ? d.condicion : '';
  if (!nombre || !/^[A-Za-z][A-Za-z0-9]{1,60}$/.test(hoja) || !CFG_RE_CLAVE.test(pestana) || !CFG_RE_COL.test(col) || !condicion) return null;
  const num = v => (v === '' || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v));
  const a = { nombre, pestana, hoja, col, label: _cfgTexto(d.label, 80) || col, unidad: _cfgTexto(d.unidad, 12), tipoCampo, condicion,
    valor: num(d.valor), min: num(d.min), max: num(d.max), opciones: _cfgListaTextos(d.opciones, 40, 30),
    equipos: _cfgListaTextos(d.equipos, 60, 300), correos: _cfgListaTextos(d.correos, 120, 10).filter(c => CFG_RE_CORREO.test(c)),
    horas: Math.min(168, Math.max(1, parseInt(d.horas, 10) || 12)), prioridad: CFG_PRIORIDADES.includes(d.prioridad) ? d.prioridad : 'Alta' };
  if (tipoCampo === 'lista' ? condicion !== 'igual' || !a.opciones.length
    : condicion === 'igual' || (condicion === 'fuera' ? a.min === null && a.max === null : a.valor === null)) return null;
  if (!a.correos.length) return null;
  return a;
}

/** ¿Esa lectura cumple la condición de la alerta? (La misma regla que el script.) */
function _cfgAlertaSeCumple(a, valor) {
  const t = String(valor ?? '').trim();
  if (!t) return false;
  if (a.tipoCampo === 'lista') return a.opciones.some(o => o.toLowerCase() === t.toLowerCase());
  const v = parseFloat(t.replace(',', '.'));
  if (!isFinite(v)) return false;
  if (a.condicion === 'menor') return v < a.valor;
  if (a.condicion === 'mayor') return v > a.valor;
  return (a.min !== null && v < a.min) || (a.max !== null && v > a.max);
}

/** Las alertas que dispara una lectura que se acaba de guardar (para
 *  decirlo en pantalla; el correo lo manda el script de avisos). */
function _cfgAlertasQueDispara(sede, p, equipo, porColumna) {
  return _cfgActivos(sede, 'alerta').map(x => x.Datos)
    .filter(a => a.hoja === p.hoja && (!a.equipos.length || a.equipos.includes(equipo)) && _cfgAlertaSeCumple(a, porColumna[a.col]))
    .map(a => a.nombre);
}

/** "Menor que 80 psi", "Fuera del rango 80 - 120 °C", "Queda en Bajo o Medio bajo". */
function _cfgTextoCondicion(a) {
  const u = a.unidad ? ' ' + a.unidad : '';
  if (a.condicion === 'igual') return 'Queda en ' + a.opciones.join(' o ');
  if (a.condicion === 'fuera') return 'Fuera del rango ' + _cfgTextoRango(a.min, a.max) + u;
  return CFG_CONDICIONES[a.condicion] + ' ' + a.valor + u;
}

/** Una variable de la biblioteca: una variable de formato sin cálculo ni
 *  condición (esas dependen de las demás variables de cada formato). */
function _cfgValidarVariable(d) {
  if (!d || typeof d !== 'object') return null;
  const c = _cfgValidarCampo({ ...d, col: 'Biblioteca', archivado: false, horometro: false, mostrarSi: null, formula: null, ref: '' });
  return c && c.tipo !== 'calculado' ? c : null;
}

function _cfgValidar(tipo, datos) {
  if (AUTO_TIPOS.includes(tipo)) return _autoValidar(tipo, datos); // automatizacion.js
  if (ACT_TIPOS.includes(tipo)) return _actValidar(tipo, datos); // activos.js
  if (INF_TIPOS.includes(tipo)) return _infValidar(tipo, datos); // informes.js
  if (GOV_TIPOS.includes(tipo)) return _govValidar(tipo, datos); // gobierno.js
  if (tipo === 'variable') return _cfgValidarVariable(datos);
  if (tipo === 'alerta') return _cfgValidarAlerta(datos);
  if (tipo === 'pestana') return _cfgValidarPestana(datos);
  if (tipo === 'formato') return _cfgValidarFormato(datos);
  if (tipo === 'lista') return _cfgValidarLista(datos);
  if (tipo === 'plantilla') return _cfgValidarPlantilla(datos);
  return null;
}

/** Una fila de CfgPublicada (o del historial) como elemento, o null si no
 *  pasa la revisión. */
/** Los datos de una celda, revisados (null si no sirven). */
function _cfgDatosDeCelda(tipo, texto) {
  if (!String(texto || '').trim()) return null;
  try { return _cfgValidar(tipo, JSON.parse(String(texto))); } catch (_) { return null; }
}

/** Una fila de CfgPublicada (o del historial) como elemento, o null si no
 *  pasa la revisión. Si trae un cambio programado cuya fecha ya llegó, rige
 *  ese; si todavía no, queda en Programado (y un elemento nuevo programado
 *  no rige hasta esa fecha). */
function _cfgParsear(fila, ahora = Date.now()) {
  const id = String(fila.Id || '').trim();
  const tipo = String(fila.Tipo || '').trim();
  if (!CFG_RE_ID.test(id) || !Object.prototype.hasOwnProperty.call(CFG_TIPOS, tipo)) return null;
  let datos = _cfgDatosDeCelda(tipo, fila.Datos);
  let estado = fila.Estado === 'Archivado' ? 'Archivado' : 'Activo';
  let programado = null;
  const desde = Date.parse(String(fila.Desde || ''));
  const proximos = isFinite(desde) ? _cfgDatosDeCelda(tipo, fila.DatosProximos) : null;
  if (proximos) {
    const estadoProximo = fila.EstadoProximo === 'Archivado' ? 'Archivado' : 'Activo';
    if (desde <= ahora) { datos = proximos; estado = estadoProximo; }
    else {
      programado = { desde: new Date(desde).toISOString(), datos: proximos, estado: estadoProximo };
      if (!datos) { datos = proximos; estado = 'Programado'; }
    }
  }
  if (!datos) return null;
  let cambios = [];
  try { cambios = (JSON.parse(String(fila.Cambios || '[]')) || []).map(x => _cfgTexto(x, 200)).filter(Boolean).slice(0, 10); } catch (_) { cambios = []; }
  return { Id: id, Tipo: tipo, Nombre: _cfgTexto(fila.Nombre, 80) || _cfgNombreDe(tipo, datos), Version: parseInt(fila.Version, 10) || 1,
    Datos: datos, Estado: estado, Por: _cfgTexto(fila.Por, 80), Fecha: String(fila.Fecha || ''), Programado: programado,
    Nota: _cfgTexto(fila.Nota, 300), Cambios: cambios, Vigente: programado || !isFinite(desde) ? String(fila.Fecha || '') : new Date(desde).toISOString() };
}

function _cfgParsearPropuesta(fila) {
  const base = _cfgParsear({ ...fila, Version: fila.VersionBase });
  if (!base || !/^PR-\d+/.test(String(fila.Codigo || ''))) return null;
  return { ...base, Codigo: String(fila.Codigo), VersionBase: parseInt(fila.VersionBase, 10) || 0,
    Accion: Object.prototype.hasOwnProperty.call(CFG_ACCIONES, fila.Accion) ? fila.Accion : 'editar',
    Motivo: _cfgTexto(fila.Motivo, 300), EstadoPropuesta: ['Pendiente', 'Aprobada', 'Rechazada', 'Retirada'].includes(fila.Estado) ? fila.Estado : 'Pendiente',
    RevisadoPor: _cfgTexto(fila.RevisadoPor, 80), FechaRevision: String(fila.FechaRevision || ''), Nota: _cfgTexto(fila.Nota, 300),
    Aprobaciones: _cfgAprobacionesDe(fila.Aprobaciones) };
}

/** Las aprobaciones parciales de una propuesta (cuatro ojos): [{ por, fecha }]. */
function _cfgAprobacionesDe(texto) {
  try {
    const l = JSON.parse(String(texto || '[]'));
    return Array.isArray(l) ? l.filter(x => x && x.por).map(x => ({ por: _cfgTexto(x.por, 80), fecha: String(x.fecha || '') })).slice(0, 5) : [];
  } catch (_) { return []; }
}

/** Un borrador: lo que alguien dejó a medias en el editor (lo ve solo
 *  quien lo hizo). Se guarda tal cual estaba en el editor, sin revisarlo
 *  todavía (puede estar incompleto): se revisa al publicarlo o proponerlo,
 *  y en pantalla siempre se pinta escapado. */
function _cfgParsearBorrador(fila) {
  if (!/^BR-\d+/.test(String(fila.Codigo || '')) || fila.Estado !== 'Borrador') return null;
  let edicion;
  try { edicion = JSON.parse(String(fila.Datos || '')); } catch (_) { return null; }
  if (!edicion || typeof edicion !== 'object' || !Object.prototype.hasOwnProperty.call(CFG_TIPOS, edicion.tipo)
    || !CFG_RE_ID.test(String(edicion.id || '')) || !edicion.datos || typeof edicion.datos !== 'object') return null;
  return { Codigo: String(fila.Codigo), Tipo: edicion.tipo, Nombre: _cfgTexto(fila.Nombre, 80) || 'Sin nombre', Por: _cfgTexto(fila.Por, 80),
    Fecha: String(fila.Fecha || ''), edicion };
}

/** Lo último de un elemento: lo programado si lo hay, o lo vigente. */
function _cfgUltimosDatos(item) { return item.Programado ? item.Programado.datos : item.Datos; }

/** "08/12/2026, 6:00 a. m." */
function _cfgFechaHora(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function _cfgNombreDe(tipo, datos) {
  if (tipo === 'pestana') return datos.label;
  if (tipo === 'lista') return LISTAS_EDITABLES[datos.lista].titulo;
  if (tipo === 'plantilla' || tipo === 'alerta' || AUTO_TIPOS.includes(tipo) || ACT_TIPOS.includes(tipo) || INF_TIPOS.includes(tipo) || GOV_TIPOS.includes(tipo)) return datos.nombre;
  if (tipo === 'variable') return datos.label + (datos.unidad ? ` [${datos.unidad}]` : '');
  return datos.titulo;
}

/* ── Lo publicado de cada sede ── */

function _cfgDe(sede) { return _cfgSedes[sede] || { publicada: [], propuestas: [] }; }
function _cfgItem(sede, id) { return _cfgDe(sede).publicada.find(x => x.Id === id) || null; }
function _cfgActivos(sede, tipo) { return _cfgDe(sede).publicada.filter(x => x.Tipo === tipo && x.Estado === 'Activo'); }
/** ¿Hay un cambio programado cuya hora ya llegó? (hay que volver a aplicar). */
function _cfgLlegoAlgunProgramado(sede) { return _cfgDe(sede).publicada.some(x => x.Programado && Date.parse(x.Programado.desde) <= Date.now()); }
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
  if (c.tipo === 'calculado' && c.formula) { campo.calculado = true; campo.formula = { ...c.formula }; }
  if (c.ayuda) campo.ayuda = c.ayuda;
  if (c.mostrarSi) campo.mostrarSi = { col: c.mostrarSi.col, valores: c.mostrarSi.valores.slice() };
  ['minDuro', 'maxDuro', 'decimales', 'saltoMax'].forEach(k => { if (c[k] !== null && c[k] !== undefined && c[k] !== '') campo[k] = Number(c[k]); });
  if (c.noBaja) campo.noBaja = true;
  if (c.ref) campo.ref = c.ref;
  const rango = _cfgTextoRango(c.min, c.max);
  if (rango) campo.hint = 'Normal: ' + rango; // así lo leen Variables y el documento
  return campo;
}

/** "80 - 120", "≤120" o "≥80" (sin unidad: así lo entiende _variablesParsearRango). */
function _cfgTextoRango(min, max) {
  const hay = v => v !== null && v !== undefined && v !== '' && isFinite(Number(v));
  if (hay(min) && hay(max)) return `${Number(min)} - ${Number(max)}`;
  if (hay(max)) return `≤${Number(max)}`;
  if (hay(min)) return `≥${Number(min)}`;
  return '';
}

/** Los formatos creados en la app para una pestaña (sin los que cambian uno del sistema). */
function _cfgFormatosDePestana(sede, clave) {
  return _cfgActivos(sede, 'formato').filter(x => x.Datos.pestana === clave && !x.Datos.base).map(x => _cfgFormatoMotor(x));
}

/** La versión de la app de un formato del sistema, si la hay. */
function _cfgFormatoQueReemplaza(sede, idBase) {
  const item = _cfgActivos(sede, 'formato').find(x => x.Datos.base === idBase);
  if (!item) return null;
  // Las casillas chicas (compacto) siguen así mientras no se les cambie el nombre.
  const f = _cfgFormatoMotor(item, idBase), originales = FORMATOS_EQUIPOS[idBase]?.campos || [];
  f.campos.forEach(c => { const o = originales.find(x => x.compacto && x.col === c.col && x.label === c.label && x.grupo === c.grupo); if (o) c.compacto = o.compacto; });
  return f;
}

/* ── Leer y guardar ── */

/** Lee una pestaña que puede no existir todavía (vacía si no está). */
function _cfgLeerHoja(nombre) { return _leerHojaSiExiste(nombre); }

function _cfgFilaPlana(f, cols) {
  return Object.fromEntries(cols.map(c => [c, String(f[c] ?? '')]));
}

/** Pone en memoria (y en el equipo, para usarla sin señal) la configuración
 *  de la sede, y la aplica. */
function _cfgGuardarLocal(sede, filasPublicadas, filasPropuestas, leidoEn = Date.now()) {
  const porId = new Map();
  filasPublicadas.map(f => _cfgParsear(f)).filter(Boolean).forEach(it => {
    const antes = porId.get(it.Id);
    if (!antes || it.Version >= antes.Version) porId.set(it.Id, it);
  });
  _cfgSedes[sede] = { publicada: [...porId.values()], propuestas: filasPropuestas.map(_cfgParsearPropuesta).filter(Boolean), leidoEn,
    borradores: filasPropuestas.map(_cfgParsearBorrador).filter(Boolean),
    filas: { publicada: filasPublicadas.map(f => _cfgFilaPlana(f, CFG_COLS_PUBLICADA)), propuestas: filasPropuestas.map(f => _cfgFilaPlana(f, CFG_COLS_PROPUESTAS)) } };
  try { localStorage.setItem(_LS_CFG + sede, JSON.stringify(_cfgSedes[sede].filas)); } catch (_) { /* navegador sin almacenamiento */ }
  _cfgAplicar(sede);
  _cfgEsperarProgramado(sede);
}

// Un cambio programado entra en vigor a su hora aunque la app siga abierta.
var _cfgTemporizador = {};
function _cfgEsperarProgramado(sede) {
  clearTimeout(_cfgTemporizador[sede]);
  const horas = _cfgDe(sede).publicada.filter(x => x.Programado).map(x => Date.parse(x.Programado.desde));
  if (!horas.length) return;
  const falta = Math.min(...horas) - Date.now();
  if (falta > 24 * 3600 * 1000) return; // más lejos: lo revisa la próxima lectura de la hoja
  _cfgTemporizador[sede] = setTimeout(() => {
    const a = _cfgSedes[sede];
    if (a && a.filas) _cfgGuardarLocal(sede, a.filas.publicada, a.filas.propuestas, a.leidoEn);
  }, Math.max(1000, falta + 1000));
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
  if (_cfgSedeEnPantalla !== sede) _cfgAplicarEnPantalla(false); // se entró a otra sede: sus listas y plantillas
  // Un cambio programado que ya entró en vigor: se aplica con lo que ya hay.
  if (actual && actual.filas && _cfgLlegoAlgunProgramado(sede)) _cfgGuardarLocal(sede, actual.filas.publicada, actual.filas.propuestas, actual.leidoEn);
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
// La sede cuya configuración está puesta en pantalla (listas, plantillas).
var _cfgSedeEnPantalla = null;

/** Aplica la configuración de la sede: sus pestañas y formatos de lectura en
 *  Reportes, Variables y el Dashboard; sus listas y sus plantillas. */
function _cfgAplicar(sede) {
  const firma = JSON.stringify(_cfgDe(sede).publicada.map(x => [x.Id, x.Version, x.Estado, x.Programado ? x.Programado.desde : '']));
  if (_cfgFirmaAplicada[sede] === firma && _cfgSedeEnPantalla === operacionActual) return;
  const cambio = _cfgFirmaAplicada[sede] !== firma;
  _cfgFirmaAplicada[sede] = firma;
  if (cambio) _cfgRegistrarApartadosVariables(sede);
  if (sede === operacionActual) _cfgAplicarEnPantalla(cambio);
}

/** Lo que va en la pantalla de la sede activa: sus listas, sus plantillas y
 *  (si cambiaron) sus pestañas de lecturas. */
function _cfgAplicarEnPantalla(cambioFormatos) {
  _cfgSedeEnPantalla = operacionActual;
  try { _cfgAplicarListas(operacionActual); } catch (e) { console.warn('Listas:', e.message); }
  try { _cfgPintarSelectorPlantillas(); } catch (e) { console.warn('Plantillas:', e.message); }
  if (cambioFormatos) { try { _formatosRehacer(); } catch (e) { console.warn('Formatos:', e.message); } }
  try { renderSidebarOperaciones(); } catch (_) { /* el menú se dibuja al terminar de cargar */ }
  try { _cfgPintarNotasVersion(); } catch (e) { console.warn('Notas de versión:', e.message); }
  try { _infPintarTablero(); } catch (e) { console.warn('Indicadores:', e.message); }
}

/* ── Notas de versión ──
   En Reportes, arriba: lo que cambió en los formularios de la sede en los
   últimos 7 días (y lo programado para los próximos 7), con el motivo y la
   lista de cambios. Cada quien lo cierra con "Entendido" (se recuerda en
   su equipo) y vuelve a salir si hay otro cambio. */

const _LS_NOTAS = 'cfgNotasVistas';
const CFG_TIPOS_CON_NOTAS = ['formato', 'pestana', 'lista', 'plantilla', 'regla', 'sla', 'cierre', 'activos', 'fallas'];
const _CFG_SEMANA = 7 * 24 * 3600 * 1000;

function _cfgNotasVistas() {
  try { return new Set(JSON.parse(localStorage.getItem(_LS_NOTAS) || '[]')); } catch (_) { return new Set(); }
}

function _cfgNotasVersion(sede, ahora = Date.now()) {
  const vistas = _cfgNotasVistas();
  const out = [];
  _cfgDe(sede).publicada.filter(x => CFG_TIPOS_CON_NOTAS.includes(x.Tipo) && (x.Nota || x.Cambios.length)).forEach(x => {
    if (x.Programado) {
      const t = Date.parse(x.Programado.desde);
      if (t - ahora < _CFG_SEMANA) out.push({ clave: `${x.Id}:${x.Version}:p`, x, cuando: t, proximo: true });
      return;
    }
    const t = Date.parse(x.Vigente);
    if (isFinite(t) && t <= ahora && ahora - t < _CFG_SEMANA) out.push({ clave: `${x.Id}:${x.Version}`, x, cuando: t, proximo: false });
  });
  return out.filter(n => !vistas.has(n.clave)).sort((a, b) => b.cuando - a.cuando).slice(0, 6);
}

function _cfgPintarNotasVersion() {
  const cont = document.getElementById('cfgNotasVersion');
  if (!cont) return;
  const notas = operacionActual ? _cfgNotasVersion(operacionActual) : [];
  cont.hidden = !notas.length;
  cont.innerHTML = notas.length ? String(html`
    <div class="cfg-notas-cabeza"><b>Cambios en los formularios</b>
      <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgNotasEntendido()">Entendido</button></div>
    <ul>${notas.map(n => html`<li><b>${n.proximo ? 'Desde el ' + _cfgFechaHora(new Date(n.cuando).toISOString()) : fmtFecha(new Date(n.cuando).toISOString())}</b> ·
      ${CFG_TIPOS[n.x.Tipo]}${n.x.Nombre !== CFG_TIPOS[n.x.Tipo] ? ` "${n.x.Nombre}"` : ''}${n.x.Nota ? html`: ${n.x.Nota}` : ''}
      ${n.x.Cambios.length ? html`<ul class="cfg-cambios">${n.x.Cambios.slice(0, 4).map(c => html`<li>${c}</li>`)}</ul>` : ''}</li>`)}</ul>`) : '';
}

function cfgNotasEntendido() {
  const vistas = _cfgNotasVistas();
  _cfgNotasVersion(operacionActual).forEach(n => vistas.add(n.clave));
  try { localStorage.setItem(_LS_NOTAS, JSON.stringify([...vistas].slice(-200))); } catch (_) { /* navegador sin almacenamiento: vuelven a salir */ }
  _cfgPintarNotasVersion();
}

/* ── Listas ── */

/** Los valores agregados de una lista en la sede: { activos, archivados }. */
function _cfgValoresLista(sede, clave) {
  const item = _cfgActivos(sede, 'lista').find(x => x.Datos.lista === clave);
  return { activos: item ? item.Datos.valores : [], archivados: item ? item.Datos.archivados : [] };
}

/** Pone los valores agregados en las listas de la pantalla (y quita los de
 *  otra sede). Lo que estaba elegido sigue elegido. */
function _cfgAplicarListas(sede) {
  Object.entries(LISTAS_EDITABLES).forEach(([clave, def]) => {
    const { activos, archivados } = _cfgValoresLista(sede, clave);
    def.selects.forEach(({ id, nuevos }) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const elegido = sel.value;
      sel.querySelectorAll('option[data-cfg]').forEach(o => o.remove());
      (nuevos ? activos : activos.concat(archivados)).forEach(v => {
        const o = document.createElement('option');
        o.value = v; o.textContent = v; o.dataset.cfg = '1';
        sel.appendChild(o);
      });
      if ([...sel.options].some(o => o.value === elegido)) sel.value = elegido;
    });
  });
}

/** Los tipos de orden de la sede activa (los del sistema y los agregados),
 *  para el Dashboard. */
function _tiposOrdenSede() {
  const { activos, archivados } = _cfgValoresLista(operacionActual, 'tiposOrden');
  return DASH_TIPOS.concat(activos, archivados.filter(v => (allOrdenes || []).some(o => o.TipoMantenimiento === v)));
}

/* ── Plantillas de orden ── */

function _cfgPlantillas(sede) {
  return _cfgActivos(sede, 'plantilla').slice().sort((a, b) => a.Datos.nombre.localeCompare(b.Datos.nombre, 'es'));
}

/** "Empezar desde una plantilla", arriba de Nueva orden: solo si la sede tiene plantillas. */
function _cfgPintarSelectorPlantillas() {
  const wrap = document.getElementById('f_plantillaWrap');
  const sel = document.getElementById('f_plantilla');
  if (!wrap || !sel) return;
  const plantillas = _cfgPlantillas(operacionActual);
  wrap.hidden = !plantillas.length;
  sel.innerHTML = String(html`<option value="">Elegir una plantilla…</option>${plantillas.map(p => html`<option value="${p.Id}">${p.Datos.nombre}${p.Datos.equipos.length ? ' — ' + p.Datos.equipos.slice(0, 3).join(', ') + (p.Datos.equipos.length > 3 ? '…' : '') : ''}</option>`)}`);
}

/** Llena Nueva orden con una plantilla: descripción, tipo, prioridad,
 *  observaciones y tareas. Si ya había algo escrito, pregunta antes. */
async function aplicarPlantillaOrden(id) {
  const sel = document.getElementById('f_plantilla');
  const item = id ? _cfgItem(operacionActual, id) : null;
  if (!item || item.Tipo !== 'plantilla') { if (sel) sel.value = ''; return; }
  const d = item.Datos;
  const tareasEscritas = [...document.querySelectorAll('#tbody_tareas tr')].some(tr => (tr.querySelector('input[type="text"]')?.value || '').trim());
  if ((document.getElementById('f_descripcion').value.trim() || tareasEscritas) && !(await confirmarAccion({
    titulo: `¿Usar la plantilla "${d.nombre}"?`, texto: 'Reemplaza la descripción, el tipo, la prioridad y las tareas que ya escribiste.', aceptar: 'Usar la plantilla' }))) {
    sel.value = '';
    return;
  }
  document.getElementById('f_descripcion').value = d.descripcion || d.nombre;
  const tipo = document.getElementById('f_tipo');
  if (d.tipo && [...tipo.options].some(o => o.value === d.tipo)) tipo.value = d.tipo;
  document.getElementById('f_prioridad').value = d.prioridad;
  if (d.observaciones) document.getElementById('f_observaciones').value = d.observaciones;
  const tbody = document.getElementById('tbody_tareas');
  tbody.innerHTML = '';
  d.tareas.forEach(t => {
    addRow('tbody_tareas', 'tarea');
    const input = tbody.lastElementChild.querySelector('input[type="text"]');
    if (input) input.value = t;
  });
  const equipo = document.getElementById('f_equipo');
  if (d.equipos.length === 1 && equipo && !equipo.value && [...equipo.options].some(o => o.value === d.equipos[0])) {
    equipo.value = d.equipos[0];
    equipo.dispatchEvent(new Event('change'));
  }
  sel.value = '';
  aviso(`Plantilla "${d.nombre}" aplicada: revisa y completa la orden.`, 'exito');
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
async function _cfgPublicar(sede, { Id, Tipo, Datos, Estado = 'Activo' }, { accion, versionBase, por, aprobadoPor = '', motivo = '', desde = '' }) {
  if (!esAdmin()) throw new Error('Solo un administrador puede publicar.');
  const limpio = _cfgValidar(Tipo, Datos);
  if (!limpio) throw new Error('La configuración no es válida.');
  const filas = await _cfgLeerHoja(CFG_HOJA_PUBLICADA);
  const vigente = filas.map(f => _cfgParsear(f)).filter(x => x && x.Id === Id).sort((a, b) => b.Version - a.Version)[0];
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
  // Las notas de versión: el motivo y lo que cambió, para los técnicos.
  const cambios = JSON.stringify(_cfgCambios(Tipo, vigente ? vigente.Datos : null, limpio, accion).slice(0, 10));
  // Programado: rige lo de ahora hasta esa fecha; después, lo nuevo.
  const programar = desde && Date.parse(desde) > Date.now();
  // Lo que rige hoy (si ya rige algo): se queda hasta la fecha programada.
  // Lo que estaba programado antes se reemplaza por lo nuevo.
  const yaRige = vigente && vigente.Estado !== 'Programado';
  const fila = programar
    ? { Id, Tipo, Nombre: yaRige ? vigente.Nombre : nombre, Version: version, Datos: yaRige ? JSON.stringify(vigente.Datos) : '', Estado: yaRige ? vigente.Estado : 'Activo',
      Por: autor, Fecha: fecha, Desde: new Date(desde).toISOString(), DatosProximos: json, EstadoProximo: Estado, Nota: _cfgTexto(motivo, 300), Cambios: cambios }
    : { Id, Tipo, Nombre: nombre, Version: version, Datos: json, Estado, Por: autor, Fecha: fecha, Desde: '', DatosProximos: '', EstadoProximo: '', Nota: _cfgTexto(motivo, 300), Cambios: cambios };
  await _actualizarFilaPorClave(CFG_HOJA_PUBLICADA, CFG_COLS_PUBLICADA, 'Id', Id, fila);
  const colsH = await asegurarHoja(CFG_HOJA_HISTORIAL, CFG_COLS_HISTORIAL);
  await appendHoja(CFG_HOJA_HISTORIAL, [_filaSegunEncabezados(colsH, { Id, Version: version, Tipo, Nombre: nombre, Accion: accion, Estado,
    Datos: json, Por: autor, AprobadoPor: aprobadoPor || _cfgUsuario(), Motivo: motivo, Fecha: fecha, Desde: programar ? fila.Desde : '' })]);
  _invalidarCacheHoja(CFG_HOJA_PUBLICADA);
  _invalidarCacheHoja(CFG_HOJA_HISTORIAL);
  const actual = _cfgDe(sede);
  const publicada = (actual.filas?.publicada || []).filter(f => f.Id !== Id)
    .concat([Object.fromEntries(Object.entries(fila).map(([k, v]) => [k, String(v)]))]);
  _cfgGuardarLocal(sede, publicada, actual.filas?.propuestas || []);
  if (_cfgHistorialCache[sede]) delete _cfgHistorialCache[sede];
  return version;
}

/** Deja un cambio como propuesta (editor) para que un admin lo apruebe. */
async function _cfgProponer(sede, { Id, Tipo, Datos }, { accion, versionBase, motivo }) {
  if (Tipo === 'permisos' && !esAdmin()) throw new Error('Los permisos solo los cambia un administrador.');
  const limpio = _cfgValidar(Tipo, Datos);
  if (!limpio) throw new Error('La configuración no es válida.');
  const json = _cfgDatosComoTexto(limpio);
  const cols = await asegurarHoja(CFG_HOJA_PROPUESTAS, CFG_COLS_PROPUESTAS);
  const actual = _cfgDe(sede);
  const codigo = _codigoConsecutivoUnico('PR', actual.filas?.propuestas || [], 4);
  const fila = { Codigo: codigo, Id, Tipo, Nombre: _cfgNombreDe(Tipo, limpio), Accion: accion, Datos: json, VersionBase: versionBase || 0,
    Motivo: _cfgTexto(motivo, 300), Estado: 'Pendiente', Por: _cfgUsuario(), Fecha: new Date().toISOString(), RevisadoPor: '', FechaRevision: '', Nota: '', Aprobaciones: '' };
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
async function _cfgGuardarCambio(sede, elemento, { accion, versionBase, motivo, desde = '' }) {
  if (!_govPuedeCambiar(elemento.Tipo, sede)) throw new Error(_govMensajeSinPermiso(elemento.Tipo));
  // Con cuatro ojos (Gobierno), el cambio de un administrador también queda
  // por aprobar; los permisos no, para no quedar sin poder quitarlos.
  if (esAdmin() && (!_govCuatroOjos(sede) || elemento.Tipo === 'permisos')) {
    const version = await _cfgPublicar(sede, elemento, { accion, versionBase, motivo, desde });
    return { publicado: true, version, desde };
  }
  if (!esEditor() && !esAdmin()) throw new Error('Solo un editor o un administrador puede cambiar la configuración.');
  const codigo = await _cfgProponer(sede, elemento, { accion, versionBase, motivo });
  return { publicado: false, codigo };
}

/* ── Pantalla: Configuración ── */

let _cfgSubActual = 'formatos';
// Lo que se está editando: { tipo, id, datos, versionBase, nuevo }
let _cfgEdicion = null;

/** Abre Configuración por su portada; con seguirEn (al actualizar
 *  deslizando), se queda en la pestaña que se estaba viendo. */
function inicializarPanelConfiguracion(seguirEn) {
  _cfgEdicion = null;
  if (!seguirEn) { _ponerPortada('configuracion'); _rutaPortada('configuracion'); }
  renderConfiguracion();
  cargarConfiguracion({ forzar: true });
}

function cfgMostrarSubTab(nombre) {
  if (!['formatos', 'biblioteca', 'listas', 'plantillas', 'alertas', 'automatizacion', 'activos', 'informes', 'gobierno', 'aprobar', 'historial'].includes(nombre)) nombre = 'formatos';
  _cfgSubActual = nombre;
  const panel = document.getElementById('panel-configuracion');
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.toggle('active', p.id === 'cfgSub-' + nombre));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.toggle('active', b.dataset.cfgtab === nombre));
  _salirDePortada('configuracion', panel.querySelector(`.inv-subtab[data-cfgtab="${nombre}"]`));
  if (nombre === 'historial') renderCfgHistorial();
  else renderConfiguracion();
}

/** Un editor sin permiso para el módulo abierto (Gobierno) lo ve en solo lectura. */
function _cfgMarcarSinPermiso() {
  if (esAdmin() || !Object.prototype.hasOwnProperty.call(GOV_MODULOS, _cfgSubActual)) return;
  if (_govPuedeCambiar(GOV_MODULOS[_cfgSubActual].tipos[0])) return;
  const cont = document.querySelector(`#cfgSub-${_cfgSubActual} > div`);
  if (!cont) return;
  _soloLecturaEditor(cont);
  // Los botones de subir archivo son etiquetas, no botones: también se esconden.
  cont.querySelectorAll('label.cfg-subir').forEach(l => { l.style.display = 'none'; });
  const aviso_ = cont.querySelector(':scope > .solo-lectura-aviso');
  if (aviso_) aviso_.textContent = 'Solo lectura: en esta sede no tienes permiso para proponer cambios aquí (Gobierno).';
}

/** En la portada, qué quedó a medio editar (al volver sin guardar). */
function _cfgPintarPortada() {
  document.querySelectorAll('#panel-configuracion .portada-tabs .inv-subtab').forEach(tab => {
    if (_cfgEdicion && _cfgEdicion.sub === tab.dataset.cfgtab) tab.dataset.aviso = 'Sin terminar'; else delete tab.dataset.aviso;
  });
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
  if (_cfgSubActual === 'listas') renderCfgListas();
  if (_cfgSubActual === 'biblioteca') renderCfgBiblioteca();
  if (_cfgSubActual === 'plantillas') renderCfgPlantillas();
  if (_cfgSubActual === 'alertas') renderCfgAlertas();
  if (_cfgSubActual === 'automatizacion') renderCfgAutomatizacion();
  if (_cfgSubActual === 'activos') renderCfgActivos();
  if (_cfgSubActual === 'informes') renderCfgInformes();
  if (_cfgSubActual === 'gobierno') renderCfgGobierno();
  _cfgMarcarSinPermiso();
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
      const rango = tipo === 'numero' ? _variablesParsearRango(c.hint) : null;
      return { col: c.col, label: m ? m[1] : c.label, unidad: m ? m[2] : '', grupo: c.grupo, tipo, min: rango?.min ?? null, max: rango?.max ?? null,
        opciones: tipo === 'lista' ? c.opciones.slice() : [], requerido: !!c.requerido, horometro: !!c.horometro,
        entero: !!(c.entero || c.horometro), grafica: !!c.escala, archivado: !!c.archivado };
    }),
  };
}

function _cfgPendienteDe(sede, id) {
  return _cfgPendientes(sede).find(p => p.Id === id) || null;
}

function renderCfgFormatos() {
  const cont = document.getElementById('cfgFormatos');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'formatos') { cont.innerHTML = String(_cfgHtmlEditor()); _cfgPintarVistaPrevia(); _cfgActivarArrastre(cont); return; }
  if (_cfgImportacion) { cont.innerHTML = String(_cfgHtmlImportacion()); return; }
  const sede = operacionActual;
  const pestanas = _cfgPestanasParaEditar(sede);
  const etiquetaGuardar = esAdmin() ? '' : ' (queda como propuesta)';
  cont.innerHTML = String(html`
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" data-onclick="cfgNuevaPestana()">Nueva pestaña de lecturas${etiquetaGuardar}</button>
      ${pestanas.length ? html`<button type="button" class="btn btn-ghost" data-onclick="cfgNuevoFormato('')">Nuevo formato${etiquetaGuardar}</button>
        <label class="btn btn-ghost cfg-subir" title="Una ficha (Columna, Tipo, Opciones) o lecturas exportadas (una columna por variable)">Crear desde Excel o CSV
          <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" aria-label="Crear un formato desde un Excel o CSV" data-onchange="cfgFormatoDesdeExcel(this)"></label>` : ''}
    </div>
    ${pestanas.length ? '' : html`<div class="card"><div class="card-body relleno-18 cap-sub">${OPERACIONES[sede]?.nombre || sede} todavía no tiene pestañas de lecturas en Reportes. Crea la primera: por ejemplo "Torres de enfriamiento", y después sus formatos (qué variables se anotan de cada equipo).</div></div>`}
    ${pestanas.map(p => _cfgHtmlTarjetaPestana(sede, p))}`);
}

function _cfgHtmlEstadoItem(sede, item, { sistema } = {}) {
  const pendiente = item ? _cfgPendienteDe(sede, item.Id) : null;
  const partes = [];
  if (sistema) partes.push(item && item.Estado !== 'Archivado' ? html`<span class="cfg-chip cfg-chip-app">Cambiado en la app · v${item.Version}</span>` : html`<span class="cfg-chip">Del sistema</span>`);
  else if (item) partes.push(item.Estado === 'Archivado' ? html`<span class="cfg-chip cfg-chip-archivado">Archivado</span>` : html`<span class="cfg-chip cfg-chip-app">Creado en la app · v${item.Version}</span>`);
  if (item && item.Programado) partes.push(html`<span class="cfg-chip cfg-chip-programado" title="Hasta entonces rige lo de ahora">${item.Estado === 'Programado' ? 'Entra' : 'Cambia'} el ${_cfgFechaHora(item.Programado.desde)}</span>`);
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
  _cfgEdicion = { sub: 'formatos', tipo: 'pestana', id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: { label: '', titulo: '', hoja: '', codigo: '' } };
  renderCfgFormatos();
}

function cfgEditarPestana(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item) return;
  if (_cfgAvisarPendiente(id)) return;
  _cfgEdicion = { sub: 'formatos', tipo: 'pestana', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))) };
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
  _cfgEdicion = { sub: 'formatos', tipo: 'formato', id, nuevo: true, versionBase: 0, datos: {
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
  const ultimos = _cfgUltimosDatos(item);
  _cfgEdicion = { sub: 'formatos', tipo: 'formato', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(ultimos)) };
  _cfgEdicion.publicados = new Set(item.Datos.campos.concat(ultimos.campos).map(c => c.col));
  renderCfgFormatos();
}

/** Cambiar un formato del sistema: la primera vez se crea su versión de la
 *  app (con las mismas columnas); después se edita esa. */
function cfgEditarFormatoSistema(clavePestana, idBase) {
  const sede = operacionActual;
  const item = _cfgDe(sede).publicada.find(x => x.Tipo === 'formato' && x.Datos.base === idBase);
  if (item) {
    if (_cfgAvisarPendiente(item.Id)) return;
    const datos = item.Estado === 'Archivado' ? _cfgDesdeFormatoCodigo(idBase, clavePestana) : JSON.parse(JSON.stringify(_cfgUltimosDatos(item)));
    _cfgEdicion = { sub: 'formatos', tipo: 'formato', id: item.Id, nuevo: false, versionBase: item.Version, datos, volverActivo: item.Estado === 'Archivado' };
  } else {
    _cfgEdicion = { sub: 'formatos', tipo: 'formato', id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: _cfgDesdeFormatoCodigo(idBase, clavePestana) };
  }
  _cfgEdicion.publicados = new Set(_cfgEdicion.datos.campos.map(c => c.col));
  renderCfgFormatos();
}

function cfgCancelarEdicion() {
  _cfgEdicion = null;
  _cfgImportacion = null;
  renderConfiguracion();
}

/* ── El editor ── */

function _cfgEquiposDeSede(sede) {
  const grupos = EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL;
  return Object.entries(grupos).map(([grupo, items]) => ({ grupo, equipos: items.map(i => String(Array.isArray(i) ? i[0] : i)) }));
}

/** El pie de todos los editores: el motivo y los botones. */
function _cfgHtmlPieEditor() {
  return html`
    <div class="field cfg-motivo"><label for="cfgMotivo">Por qué el cambio${esAdmin() ? ' (opcional)' : ''}</label>
      <input id="cfgMotivo" maxlength="300" placeholder="${esAdmin() ? 'Queda en el historial' : 'Lo ve el administrador que lo revisa'}"></div>
    ${esAdmin() ? html`<div class="cfg-programar">
      <label class="cfg-check"><input type="checkbox" id="cfgProgramar" data-onchange="_cfgMostrarProgramar(this.checked)"> Programar: que entre en vigor más tarde (por ejemplo, al cambio de turno)</label>
      <input type="datetime-local" id="cfgDesde" hidden aria-label="Fecha y hora en que entra en vigor">
    </div>` : ''}
    <div id="cfgEditorMsg" class="mensaje-error" role="status"></div>
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" id="cfgBtnGuardar" data-onclick="cfgGuardarEdicion()">${esAdmin() ? 'Publicar' : 'Enviar para aprobación'}</button>
      <button type="button" class="btn btn-ghost" data-onclick="cfgGuardarBorrador()" title="Solo lo ves tú; lo sigues cuando quieras desde la pestaña de propuestas">Guardar borrador</button>
      <button type="button" class="btn btn-ghost" data-onclick="cfgCancelarEdicion()">Cancelar</button>
    </div>`;
}

function _cfgMostrarProgramar(si) {
  const el = document.getElementById('cfgDesde');
  if (!el) return;
  el.hidden = !si;
  if (si) {
    const minimo = new Date(Date.now() + 5 * 60000);
    el.min = new Date(minimo.getTime() - minimo.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    if (!el.value) el.value = el.min;
  }
}

/** La fecha de "Programar" del editor ('' si no se programa), o { error }. */
function _cfgDesdeDelEditor() {
  if (!document.getElementById('cfgProgramar')?.checked) return '';
  const t = Date.parse(document.getElementById('cfgDesde')?.value || '');
  if (!isFinite(t)) return { error: 'Escoge la fecha y la hora en que entra en vigor.' };
  if (t <= Date.now()) return { error: 'La fecha programada tiene que ser más adelante.' };
  return new Date(t).toISOString();
}

/** Los equipos de la sede para marcar (los del editor que no están en la
 *  lista de la sede salen aparte, marcados). */
function _cfgHtmlEquipos(elegidos) {
  const grupos = _cfgEquiposDeSede(operacionActual);
  const enLista = new Set(grupos.flatMap(g => g.equipos));
  const otros = elegidos.filter(x => !enLista.has(x));
  const casilla = (eq, marcado) => html`<label class="cfg-equipo" data-equipo="${eq.toLowerCase()}"><input type="checkbox" value="${eq}"${marcado ? html.crudo(' checked') : ''} data-onchange="_cfgMarcarEquipo(this.value, this.checked)"> ${eq}</label>`;
  return html`
    <input id="cfgBuscarEquipo" class="cfg-buscar" placeholder="Buscar equipo…" aria-label="Buscar equipo" data-oninput="_cfgFiltrarEquipos(this.value)">
    <div class="cfg-equipos" id="cfgEquipos">
      ${grupos.filter(g => g.equipos.length).map(g => html`<fieldset class="cfg-grupo-equipos"><legend>${g.grupo}</legend>${g.equipos.map(eq => casilla(eq, elegidos.includes(eq)))}</fieldset>`)}
      ${otros.length ? html`<fieldset class="cfg-grupo-equipos"><legend>Otros (ya estaban elegidos)</legend>${otros.map(eq => casilla(eq, true))}</fieldset>` : ''}
    </div>
    <div class="cap-sub" id="cfgEquiposResumen">${elegidos.length} equipo${elegidos.length === 1 ? '' : 's'} elegido${elegidos.length === 1 ? '' : 's'}.</div>`;
}

function _cfgHtmlEditor() {
  const e = _cfgEdicion;
  const pie = _cfgHtmlPieEditor();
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
  _cfgAsegurarUids(d.campos);
  const pestanas = _cfgPestanasParaEditar(sede).filter(p => !p.archivada || p.key === d.pestana);
  const pestanaActual = pestanas.find(p => p.key === d.pestana);
  const biblioteca = _cfgActivos(sede, 'variable').slice().sort((a, b) => a.Nombre.localeCompare(b.Nombre, 'es'));
  const secciones = [...new Set(d.campos.filter(c => !c.archivado).map(c => _cfgTexto(c.grupo, 40)).filter(Boolean))];
  const activos = d.campos.map((c, i) => ({ c, i })).filter(x => !x.c.archivado);
  const archivados = d.campos.map((c, i) => ({ c, i })).filter(x => x.c.archivado);
  return html`
    <div class="card"><div class="card-head">${e.nuevo ? (d.base ? 'Cambiar un formato del sistema' : 'Nuevo formato de lectura') : 'Cambiar el formato'}${d.base ? html` <span class="cfg-sub">(el original sigue guardado: "Volver al original" lo trae de vuelta)</span>` : ''}</div>
      <div class="card-body relleno-18">
        ${e.origen ? _cfgHtmlOrigenExcel(e.origen) : ''}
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
        ${_cfgHtmlEquipos(d.equipos)}

        <h3 class="cfg-h3">Variables *</h3>
        <p class="cap-sub cfg-p">Lo que se anota de cada equipo, por secciones. Un número puede llevar su unidad, su rango normal y sus límites; en "Opciones avanzadas" van la ayuda para el técnico, cuándo se muestra y las validaciones. Se ordenan arrastrando (⠿) o con las flechas. Una variable que ya se publicó no se borra: se archiva, para no perder sus lecturas.</p>
        <datalist id="cfgGruposLista">${secciones.map(g => html`<option value="${g}"></option>`)}</datalist>
        <div class="cfg-campos">${activos.map(({ c, i }, n) => _cfgHtmlCampo(c, i, n, activos.length))}</div>
        <div class="cfg-acciones">
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgAgregarCampo()">+ Agregar variable</button>
          ${biblioteca.length ? html`<select id="cfgDesdeBiblioteca" aria-label="Agregar una variable de la biblioteca" data-onchange="cfgAgregarDesdeBiblioteca(this.value)">
            <option value="">+ Desde la biblioteca…</option>${biblioteca.map(v => html`<option value="${v.Id}">${v.Nombre}</option>`)}</select>` : ''}
        </div>
        ${archivados.length ? html`<details class="cfg-archivados"><summary>Variables archivadas (${archivados.length})</summary>
          <ul>${archivados.map(({ c, i }) => html`<li>${c.label}${c.unidad ? ` [${c.unidad}]` : ''} <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgRestaurarCampo(${i})">Volver a activar</button></li>`)}</ul></details>` : ''}

        <h3 class="cfg-h3 cfg-vp-cabeza">Vista previa
          <span class="cfg-vp-modos" role="group" aria-label="Ver como">
            <button type="button" class="btn btn-ghost btn-sm${e.vistaCelular ? '' : ' activo'}" aria-pressed="${e.vistaCelular ? 'false' : 'true'}" data-onclick="cfgVistaComo(false)">Computador</button>
            <button type="button" class="btn btn-ghost btn-sm${e.vistaCelular ? ' activo' : ''}" aria-pressed="${e.vistaCelular ? 'true' : 'false'}" data-onclick="cfgVistaComo(true)">Celular</button>
          </span></h3>
        <p class="cap-sub cfg-p">Pruébalo aquí: las condiciones y los cálculos funcionan como en Reportes. Nada de lo que escribas se guarda.</p>
        <div class="cfg-vista-previa${e.vistaCelular ? ' cfg-vp-celular' : ''}" id="cfgVistaPrevia" aria-label="Así se ve el formulario"></div>
        <div class="cfg-acciones">
          ${d.equipos.length ? html`<label class="cfg-sub" for="cfgPruebaEquipo">Probar con</label>
            <select id="cfgPruebaEquipo" aria-label="Equipo para la prueba">${d.equipos.map(eq => html`<option value="${eq}"${eq === e.equipoPrueba ? html.crudo(' selected') : ''}>${eq}</option>`)}</select>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgProbarLectura()">Probar como lectura</button>
        </div>
        <div id="cfgPruebaResultado" class="cfg-prueba" role="status" hidden></div>
        ${pie}
      </div></div>`;
}

/** Cada variable del editor tiene una clave fija mientras se edita (su
 *  columna, o una provisional si es nueva): con ella se apunta desde la
 *  condición o el cálculo de otra, aunque todavía no tenga columna. */
function _cfgAsegurarUids(campos) {
  campos.forEach(c => { if (!c.uid) c.uid = c.col || ('n' + Math.random().toString(36).slice(2, 9)); });
}

/** Lo que muestra una variable en las listas del editor ("Presión [psi]"). */
function _cfgEtiquetaCampo(c) { return (_cfgTexto(c.label, 80) || '(sin nombre)') + (c.unidad ? ` [${c.unidad}]` : ''); }

/** Una lista desplegable del editor de una variable. */
function _cfgSelectCampo(i, id, clave, lista, valor, vacio) {
  return html`<select id="${id}" data-onchange="_cfgCampoValor(${i}, ${html.arg(clave)}, this.value)">
    ${vacio ? html`<option value="">${vacio}</option>` : ''}${lista.map(([v, t]) => html`<option value="${v}"${String(v) === String(valor ?? '') ? html.crudo(' selected') : ''}>${t}</option>`)}</select>`;
}

function _cfgHtmlCampo(c, i, n, total) {
  const e = _cfgEdicion;
  const enBiblioteca = e.tipo === 'variable';
  const tipos = Object.entries(CFG_TIPOS_CAMPO).filter(([v]) => !(enBiblioteca && v === 'calculado'));
  const esNum = c.tipo === 'numero' || c.tipo === 'calculado';
  return html`
    <div class="cfg-campo${c.mostrarSi ? ' cfg-campo-condicional' : ''}" data-campo="${i}" data-uid="${c.uid}">
      <div class="cfg-campo-fila">
        ${enBiblioteca ? '' : html`<span class="cfg-arrastre" draggable="true" title="Arrastra para mover" aria-hidden="true">⠿</span>`}
        <div class="field cfg-c-nombre"><label for="cfgC${i}_label">Nombre *</label><input id="cfgC${i}_label" maxlength="80" value="${c.label}" data-onchange="_cfgCampoValor(${i}, 'label', this.value)"></div>
        <div class="field cfg-c-tipo"><label for="cfgC${i}_tipo">Tipo</label>${_cfgSelectCampo(i, `cfgC${i}_tipo`, 'tipo', tipos, c.tipo)}</div>
        ${esNum ? html`<div class="field cfg-c-unidad"><label for="cfgC${i}_unidad">Unidad</label><input id="cfgC${i}_unidad" maxlength="12" value="${c.unidad}" placeholder="psi" data-onchange="_cfgCampoValor(${i}, 'unidad', this.value)"></div>
          <div class="field cfg-c-rango"><label for="cfgC${i}_min">Normal desde</label><input id="cfgC${i}_min" inputmode="decimal" value="${c.min ?? ''}" placeholder="—" data-onchange="_cfgCampoValor(${i}, 'min', this.value)"></div>
          <div class="field cfg-c-rango"><label for="cfgC${i}_max">hasta</label><input id="cfgC${i}_max" inputmode="decimal" value="${c.max ?? ''}" placeholder="—" data-onchange="_cfgCampoValor(${i}, 'max', this.value)"></div>` : ''}
        <div class="field cfg-c-grupo"><label for="cfgC${i}_grupo">Sección</label><input id="cfgC${i}_grupo" maxlength="40" value="${c.grupo}" placeholder="Variables" list="cfgGruposLista" data-onchange="_cfgCampoValor(${i}, 'grupo', this.value)"></div>
      </div>
      ${c.tipo === 'lista' ? html`<div class="field"><label for="cfgC${i}_opciones">Opciones (separadas por coma) *</label><input id="cfgC${i}_opciones" maxlength="600" value="${c.opciones.join(', ')}" placeholder="Alto, Medio, Bajo" data-onchange="_cfgCampoValor(${i}, 'opciones', this.value)"></div>` : ''}
      ${c.tipo === 'calculado' ? _cfgHtmlFormula(c, i) : ''}
      ${_cfgHtmlPieCampo(c, i, n, total, enBiblioteca)}
      ${_cfgHtmlAvanzado(c, i, enBiblioteca)}
    </div>`;
}

/** El cálculo de una variable calculada: la operación y sus dos variables
 *  (números de este formato, o cálculos de más arriba). */
function _cfgHtmlFormula(c, i) {
  const campos = _cfgEdicion.datos.campos;
  const pos = campos.indexOf(c);
  const numericos = campos.filter(x => !x.archivado && x.uid !== c.uid && (x.tipo === 'numero' || (x.tipo === 'calculado' && campos.indexOf(x) < pos)))
    .map(x => [x.uid, _cfgEtiquetaCampo(x)]);
  return html`<div class="cfg-campo-fila cfg-formula">
    <div class="field"><label for="cfgC${i}_op">Cálculo *</label>${_cfgSelectCampo(i, `cfgC${i}_op`, 'op', Object.entries(CFG_OPERACIONES), c.formula?.op, 'Elegir…')}</div>
    <div class="field"><label for="cfgC${i}_a">A *</label>${_cfgSelectCampo(i, `cfgC${i}_a`, 'a', numericos, c.formula?.a, 'Elegir…')}</div>
    <div class="field"><label for="cfgC${i}_b">B *</label>${_cfgSelectCampo(i, `cfgC${i}_b`, 'b', numericos, c.formula?.b, 'Elegir…')}</div>
  </div>`;
}

/** La fila de abajo de una variable: obligatoria, horómetro, graficar y los botones. */
function _cfgHtmlPieCampo(c, i, n, total, enBiblioteca) {
  const publicado = _cfgEdicion.publicados && _cfgEdicion.publicados.has(c.col);
  return html`<div class="cfg-campo-fila cfg-campo-pie">
    ${c.tipo === 'calculado' ? html`<span class="cfg-sub">Se llena solo al tomar la lectura.</span>` : html`<label class="cfg-check"><input type="checkbox"${c.requerido ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'requerido', this.checked)"> Obligatoria</label>`}
    ${c.tipo === 'numero' && !enBiblioteca ? html`<label class="cfg-check"><input type="checkbox"${c.horometro ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'horometro', this.checked)"> Es el horómetro (pasa a las horas del Plan)</label>` : ''}
    ${c.tipo === 'lista' ? html`<label class="cfg-check"><input type="checkbox"${c.grafica ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'grafica', this.checked)"> Graficar (la primera opción va abajo)</label>` : ''}
    ${c.ref ? html`<span class="cfg-chip" title="Viene de la biblioteca de variables">Biblioteca</span>` : ''}
    ${enBiblioteca ? '' : html`<span class="cfg-campo-botones">
      <button type="button" class="btn btn-ghost btn-sm" aria-label="Subir ${c.label}" data-onclick="cfgMoverCampo(${i}, -1)"${n === 0 ? html.crudo(' disabled') : ''}>↑</button>
      <button type="button" class="btn btn-ghost btn-sm" aria-label="Bajar ${c.label}" data-onclick="cfgMoverCampo(${i}, 1)"${n === total - 1 ? html.crudo(' disabled') : ''}>↓</button>
      <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgQuitarCampo(${i})">${publicado ? 'Archivar' : 'Quitar'}</button>
    </span>`}
  </div>`;
}

/** "Opciones avanzadas": ayuda, límites, decimales, contra la lectura
 *  anterior y la condición para mostrarse. */
function _cfgHtmlAvanzado(c, i, enBiblioteca) {
  const esNum = c.tipo === 'numero' || c.tipo === 'calculado';
  const hay = v => v !== '' && v !== null && v !== undefined;
  const abierto = c.ayuda || c.mostrarSi || hay(c.minDuro) || hay(c.maxDuro) || hay(c.decimales) || c.noBaja || c.saltoMax;
  const controles = enBiblioteca ? [] : _cfgEdicion.datos.campos.filter(x => !x.archivado && x.uid !== c.uid && ['lista', 'sino', 'estado'].includes(x.tipo));
  const ctl = c.mostrarSi ? controles.find(x => x.uid === c.mostrarSi.col) : null;
  return html`<details class="cfg-avanzado"${abierto ? html.crudo(' open') : ''}>
    <summary>Opciones avanzadas</summary>
    <div class="field"><label for="cfgC${i}_ayuda">Ayuda para el técnico (sale debajo del campo)</label><input id="cfgC${i}_ayuda" maxlength="150" value="${c.ayuda || ''}" placeholder="Ej.: medir con el equipo en carga, en el manómetro de la descarga" data-onchange="_cfgCampoValor(${i}, 'ayuda', this.value)"></div>
    ${esNum ? html`<div class="cfg-campo-fila">
      <div class="field cfg-c-rango"><label for="cfgC${i}_minDuro">No deja guardar menos de</label><input id="cfgC${i}_minDuro" inputmode="decimal" value="${c.minDuro ?? ''}" placeholder="—" data-onchange="_cfgCampoValor(${i}, 'minDuro', this.value)"></div>
      <div class="field cfg-c-rango"><label for="cfgC${i}_maxDuro">ni más de</label><input id="cfgC${i}_maxDuro" inputmode="decimal" value="${c.maxDuro ?? ''}" placeholder="—" data-onchange="_cfgCampoValor(${i}, 'maxDuro', this.value)"></div>
      <div class="field cfg-c-rango"><label for="cfgC${i}_decimales">Decimales</label>${_cfgSelectCampo(i, `cfgC${i}_decimales`, 'decimales', [[0, 'Entero'], [1, '1'], [2, '2'], [3, '3'], [4, '4']], c.decimales, 'Libre')}</div>
    </div>` : ''}
    ${c.tipo === 'numero' && !enBiblioteca ? html`<div class="cfg-campo-fila">
      <label class="cfg-check"><input type="checkbox"${c.noBaja ? html.crudo(' checked') : ''} data-onchange="_cfgCampoValor(${i}, 'noBaja', this.checked)"> No puede bajar respecto a la lectura anterior (contadores, horómetro)</label>
      <div class="field cfg-c-rango"><label for="cfgC${i}_salto">Preguntar si cambia más de (%)</label><input id="cfgC${i}_salto" inputmode="decimal" value="${c.saltoMax ?? ''}" placeholder="—" data-onchange="_cfgCampoValor(${i}, 'saltoMax', this.value)"></div>
    </div>` : ''}
    ${enBiblioteca ? '' : html`<div class="cfg-campo-fila">
      <div class="field"><label for="cfgC${i}_si">Mostrar solo si</label>${_cfgSelectCampo(i, `cfgC${i}_si`, 'mostrarSiCol', controles.map(x => [x.uid, _cfgEtiquetaCampo(x)]), c.mostrarSi?.col, 'Siempre')}</div>
      ${ctl ? html`<fieldset class="cfg-grupo-equipos cfg-si-valores"><legend>queda en</legend>${_cfgOpcionesDeCampo(ctl).map(o => html`<label class="cfg-equipo"><input type="checkbox" value="${o}"${c.mostrarSi.valores.includes(o) ? html.crudo(' checked') : ''} data-onchange="_cfgCondicionValor(${i}, this.value, this.checked)"> ${o}</label>`)}</fieldset>` : ''}
    </div>`}
  </details>`;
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
  if (['min', 'max', 'minDuro', 'maxDuro', 'saltoMax'].includes(clave)) valor = String(valor).trim().replace(',', '.');
  if (clave === 'decimales') valor = valor === '' ? null : Number(valor);
  if (clave === 'horometro' && valor) _cfgEdicion.datos.campos.forEach(x => { x.horometro = false; });
  // El cálculo: la operación y sus dos variables.
  if (['op', 'a', 'b'].includes(clave)) {
    c.formula = { op: '', a: '', b: '', ...(c.formula || {}), [clave]: valor };
    _cfgPintarVistaPrevia();
    return;
  }
  // La condición: de qué variable depende (los valores se marcan aparte).
  if (clave === 'mostrarSiCol') {
    c.mostrarSi = valor ? { col: valor, valores: [] } : null;
    _cfgRepintarEditor();
    return;
  }
  c[clave] = valor;
  if (clave === 'tipo') { if (valor !== 'calculado') c.formula = null; _cfgRepintarEditor(); return; }
  if (clave === 'horometro' || clave === 'label' || clave === 'unidad') { _cfgRepintarEditor(); return; }
  _cfgPintarVistaPrevia();
}

function _cfgCondicionValor(i, opcion, marcada) {
  const c = _cfgEdicion && _cfgEdicion.datos.campos[i];
  if (!c || !c.mostrarSi) return;
  c.mostrarSi.valores = c.mostrarSi.valores.filter(x => x !== opcion);
  if (marcada) c.mostrarSi.valores.push(opcion);
  _cfgPintarVistaPrevia();
}

/** Vuelve a pintar el editor (al cambiar de tipo una variable, moverla…),
 *  sin perder lo escrito en los campos de arriba. */
function _cfgRepintarEditor() {
  const motivo = document.getElementById('cfgMotivo')?.value || '';
  const y = window.scrollY;
  renderConfiguracion();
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
/** Las variables del editor como las arma el motor (con su clave del editor
 *  como columna: las nuevas todavía no tienen la suya). */
function _cfgCamposVistaPrevia(d) {
  _cfgAsegurarUids(d.campos);
  const completa = f => f && f.op && f.a && f.b;
  return d.campos.filter(c => !c.archivado && _cfgTexto(c.label, 80)).map((c, k) => ({ ..._cfgCampoMotor({ ...c, col: c.uid,
    grupo: _cfgTexto(c.grupo, 40) || 'Variables', label: _cfgTexto(c.label, 80),
    tipo: c.tipo === 'calculado' && !completa(c.formula) ? 'numero' : c.tipo, formula: completa(c.formula) ? c.formula : null,
    opciones: c.tipo === 'lista' ? (c.opciones.length ? c.opciones : ['(sin opciones)']) : c.opciones,
    mostrarSi: c.mostrarSi && c.mostrarSi.valores.length ? c.mostrarSi : null }), id: 'vp' + k }));
}

function _cfgPintarVistaPrevia() {
  const cont = document.getElementById('cfgVistaPrevia');
  if (!cont || !_cfgEdicion || _cfgEdicion.tipo !== 'formato') return;
  const d = _cfgEdicion.datos;
  const campos = _cfgCamposVistaPrevia(d);
  const resultado = document.getElementById('cfgPruebaResultado');
  if (resultado) resultado.hidden = true;
  cont.innerHTML = campos.length
    ? `<div class="cfg-vp-titulo">${esc(_cfgTexto(d.titulo, 60) || 'Formato sin nombre')}</div>` + _htmlCamposReporteCompresor(null, campos, 'cfgvp')
    : '<div class="cap-sub">Agrega al menos una variable.</div>';
  _formularioDinamico(cont, campos, 'cfgvp');
}

/** Modo prueba: lo escrito en la vista previa pasa por las mismas
 *  revisiones que una lectura de verdad (obligatorias, límites, decimales,
 *  saltos contra la última lectura del equipo, rango normal, alertas que se
 *  dispararían), sin guardar nada. */
function cfgProbarLectura() {
  const e = _cfgEdicion;
  const cont = document.getElementById('cfgVistaPrevia');
  const salida = document.getElementById('cfgPruebaResultado');
  if (!e || e.tipo !== 'formato' || !cont || !salida) return;
  const campos = _cfgCamposVistaPrevia(e.datos);
  const equipo = document.getElementById('cfgPruebaEquipo')?.value || '';
  e.equipoPrueba = equipo;
  const lineas = _cfgResultadoPrueba(e.datos.pestana, equipo, campos);
  salida.hidden = false;
  salida.innerHTML = String(html`<b>Prueba${equipo ? ' con ' + equipo : ''} (no se guardó nada):</b>
    <ul>${lineas.map(l => html`<li class="cfg-prueba-${l.tipo}">${l.texto}</li>`)}</ul>`);
}

function _cfgResultadoPrueba(clavePestana, equipo, campos) {
  const porCol = new Map(campos.map(c => [c.col, c]));
  const valores = _valoresFormulario(campos, 'cfgvp');
  const visibles = campos.filter(c => _campoVisibleEn(c, porCol, valores));
  const lectura = _medicionesReporteCompresor(visibles.filter(c => !c.calculado), { medicionesOpcionales: true }, 'cfgvp');
  if (lectura.error) return [{ tipo: 'error', texto: 'No se guardaría: ' + lectura.error }];
  const { porColumna, vacios } = lectura;
  visibles.filter(c => c.calculado).forEach(c => { const v = _calcularCampo(c, porColumna); if (v !== '') porColumna[c.col] = v; });
  const revision = _validarLecturaFormato(clavePestana, equipo, _isoLocal(new Date()), visibles, porColumna);
  if (revision.error) return [{ tipo: 'error', texto: 'No se guardaría: ' + revision.error }];
  const out = [{ tipo: 'ok', texto: `Se guardaría${vacios ? ` (con ${vacios === 1 ? '1 variable vacía' : vacios + ' variables vacías'})` : ''}.` }];
  const ocultas = campos.length - visibles.length;
  if (ocultas) out.push({ tipo: 'info', texto: `${ocultas === 1 ? '1 variable no se pide' : ocultas + ' variables no se piden'} con estas respuestas.` });
  visibles.filter(c => c.calculado && porColumna[c.col] !== undefined).forEach(c => out.push({ tipo: 'info', texto: `${c.label} = ${porColumna[c.col]}` }));
  _camposFueraDeRango(visibles, porColumna).forEach(x => out.push({ tipo: 'duda', texto: `Preguntaría: ${x.campo.label} = ${x.valor} está fuera de lo normal (${_variablesTextoRango(x.rango)}).` }));
  revision.confirmar.forEach(t => out.push({ tipo: 'duda', texto: 'Preguntaría por el salto: ' + t }));
  const p = _pestanaFormato(clavePestana);
  const alertas = p ? _cfgAlertasQueDispara(operacionActual, p, equipo, porColumna) : [];
  if (alertas.length) out.push({ tipo: 'duda', texto: 'Avisaría por correo: ' + alertas.join(', ') + '.' });
  return out;
}

function cfgVistaComo(celular) {
  if (!_cfgEdicion) return;
  _cfgEdicion.vistaCelular = !!celular;
  _cfgRepintarEditor();
}

/** Arrastrar una variable (por su ⠿) a otro lugar de la lista. */
function _cfgActivarArrastre(cont) {
  const lista = cont.querySelector('.cfg-campos');
  if (!lista) return;
  let origen = null;
  const limpiar = () => lista.querySelectorAll('.cfg-soltar, .cfg-arrastrando').forEach(x => x.classList.remove('cfg-soltar', 'cfg-arrastrando'));
  lista.addEventListener('dragstart', ev => {
    const asa = ev.target.closest && ev.target.closest('.cfg-arrastre');
    if (!asa) return;
    const tarjeta = asa.closest('.cfg-campo');
    origen = Number(tarjeta.dataset.campo);
    tarjeta.classList.add('cfg-arrastrando');
    try { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(origen)); } catch (_) { /* navegador sin datos de arrastre */ }
  });
  lista.addEventListener('dragover', ev => {
    if (origen === null) return;
    ev.preventDefault();
    const sobre = ev.target.closest && ev.target.closest('.cfg-campo');
    lista.querySelectorAll('.cfg-soltar').forEach(x => { if (x !== sobre) x.classList.remove('cfg-soltar'); });
    if (sobre) sobre.classList.add('cfg-soltar');
  });
  lista.addEventListener('drop', ev => {
    ev.preventDefault();
    const sobre = ev.target.closest && ev.target.closest('.cfg-campo');
    const desde = origen;
    origen = null;
    limpiar();
    if (desde !== null && sobre) cfgMoverCampoA(desde, Number(sobre.dataset.campo));
  });
  lista.addEventListener('dragend', () => { origen = null; limpiar(); });
}

/** Lleva la variable de la posición `desde` a la de `hasta`. */
function cfgMoverCampoA(desde, hasta) {
  const campos = _cfgEdicion && _cfgEdicion.datos.campos;
  if (!campos || desde === hasta || !campos[desde] || !campos[hasta]) return;
  const [c] = campos.splice(desde, 1);
  campos.splice(hasta, 0, c);
  _cfgRepintarEditor();
}

/** Una variable de la biblioteca, copiada al formato (con su enlace a la biblioteca). */
function cfgAgregarDesdeBiblioteca(id) {
  const item = id ? _cfgItem(operacionActual, id) : null;
  const sel = document.getElementById('cfgDesdeBiblioteca');
  if (sel) sel.value = '';
  if (!item || item.Tipo !== 'variable' || !_cfgEdicion) return;
  const d = _cfgEdicion.datos;
  if (d.campos.length >= CFG_MAX_CAMPOS) { aviso(`Un formato lleva como mucho ${CFG_MAX_CAMPOS} variables.`, 'info'); return; }
  const v = JSON.parse(JSON.stringify(item.Datos));
  d.campos.push({ ...v, col: '', uid: '', nueva: true, archivado: false, ref: item.Id, horometro: false, mostrarSi: null, formula: null });
  _cfgRepintarEditor();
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

/** Qué está mal en el rango normal de una variable, o '' si está bien. */
function _cfgErrorRango(c) {
  const vacio = v => v === '' || v === null || v === undefined;
  if (['min', 'max'].some(k => !vacio(c[k]) && !isFinite(Number(c[k])))) return 'el rango normal tiene que ser un número (usa punto para decimales).';
  if (!vacio(c.min) && !vacio(c.max) && Number(c.min) > Number(c.max)) return 'el rango normal va de menor a mayor.';
  return '';
}

/** Lo que está mal en las opciones avanzadas de una variable, o ''. */
function _cfgErrorAvanzado(c, activos) {
  const label = _cfgTexto(c.label, 80) || 'una variable';
  const vacio = v => v === '' || v === null || v === undefined;
  if (c.tipo === 'calculado') {
    const f = c.formula || {};
    if (!f.op || !f.a || !f.b) return `En "${label}", elige el cálculo y sus dos variables.`;
    const pos = activos.indexOf(c);
    const malo = [f.a, f.b].find(u => { const x = activos.find(y => y.uid === u); return !x || x === c || !(x.tipo === 'numero' || (x.tipo === 'calculado' && activos.indexOf(x) < pos)); });
    if (malo) return `En "${label}", el cálculo usa una variable que ya no es un número de este formato (o un cálculo de más abajo).`;
  }
  if (c.mostrarSi) {
    const ctl = activos.find(x => x.uid === c.mostrarSi.col);
    if (!ctl) return `"${label}" depende de una variable que ya no está: elige otra o "Siempre".`;
    if (!c.mostrarSi.valores.length) return `En "${label}", marca con qué valores de "${_cfgTexto(ctl.label, 80)}" se muestra (o elige "Siempre").`;
  }
  if (c.tipo === 'numero' || c.tipo === 'calculado') {
    const limites = _cfgErrorRango({ min: c.minDuro, max: c.maxDuro });
    if (limites) return `En "${label}", ${limites.replace('el rango normal', 'el límite')}`;
    if (!vacio(c.saltoMax) && !(Number(c.saltoMax) > 0)) return `En "${label}", el cambio que pregunta tiene que ser un porcentaje mayor que 0.`;
  }
  return '';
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
  _cfgAsegurarUids(d.campos);
  const activos = d.campos.filter(c => !c.archivado);
  if (!activos.length) return { error: 'El formato necesita al menos una variable.' };
  const nombres = new Set();
  for (const c of activos) {
    const error = _cfgErrorAvanzado(c, activos);
    if (error) return { error };
    const label = _cfgTexto(c.label, 80);
    if (!label) return { error: 'Cada variable necesita su nombre.' };
    const clave = (label + '|' + (c.tipo === 'numero' ? _cfgTexto(c.unidad, 12) : '')).toLowerCase();
    if (nombres.has(clave)) return { error: `Hay dos variables "${label}".` };
    nombres.add(clave);
    if (c.tipo === 'lista' && _cfgListaTextos(c.opciones, 40, 30).length < 2) return { error: `La lista "${label}" necesita al menos dos opciones.` };
    const rangoMal = c.tipo === 'numero' && _cfgErrorRango(c);
    if (rangoMal) return { error: `En "${label}", ${rangoMal}` };
  }
  // Las variables nuevas reciben su columna (una que la hoja no use).
  const usadas = _cfgColumnasUsadas(sede, d.pestana, e.id);
  d.campos.forEach(c => { if (c.col && !c.nueva) usadas.add(c.col); });
  const conCol = d.campos.map(c => {
    if (c.col && !c.nueva) return { ...c };
    const raiz = (d.prefijo + (_cfgPascal(c.label, 30) || 'Variable')).slice(0, 40);
    let col = raiz, n = 2;
    while (usadas.has(col)) col = raiz + (n++);
    usadas.add(col);
    const resto = { ...c, col };
    delete resto.nueva;
    return resto;
  });
  // La condición y el cálculo apuntaban a la clave del editor: ahora, a la columna.
  const uidACol = new Map(conCol.map(c => [c.uid, c.col]));
  const campos = conCol.map(c => {
    const r = { ...c };
    if (r.mostrarSi) r.mostrarSi = { col: uidACol.get(r.mostrarSi.col) || r.mostrarSi.col, valores: r.mostrarSi.valores.slice() };
    if (r.formula) r.formula = { op: r.formula.op, a: uidACol.get(r.formula.a) || r.formula.a, b: uidACol.get(r.formula.b) || r.formula.b };
    delete r.uid;
    return r;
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
  const preparar = { pestana: _cfgPrepararPestana, formato: _cfgPrepararFormato, lista: _cfgPrepararLista, plantilla: _cfgPrepararPlantilla, alerta: _cfgPrepararAlerta,
    variable: _cfgPrepararVariable, regla: _autoPrepararRegla, sla: _autoPrepararSla, cierre: _autoPrepararCierre,
    activos: _actPrepararActivos, fallas: _actPrepararFallas, pdf: _infPrepararPdf, kpi: _infPrepararKpi,
    permisos: _govPrepararPermisos }[e.tipo];
  if (!_govPuedeCambiar(e.tipo, sede)) { msg.textContent = _govMensajeSinPermiso(e.tipo); return; }
  const listo = preparar(sede, e);
  if (listo.error) { msg.textContent = listo.error; return; }
  const motivo = document.getElementById('cfgMotivo')?.value || '';
  if (!esAdmin() && !_cfgTexto(motivo, 300)) { msg.textContent = 'Cuenta en una línea por qué el cambio: lo ve quien lo revisa.'; return; }
  const desde = esAdmin() ? _cfgDesdeDelEditor() : '';
  if (desde && desde.error) { msg.textContent = desde.error; return; }
  // Antes de guardar: lo que el cambio toca fuera del formulario.
  const impacto = _cfgImpacto(sede, { Id: e.id, Tipo: e.tipo, Datos: listo.datos, Estado: 'Activo' }, _cfgAntesDeEdicion(sede, e));
  if (impacto.length && !(await confirmarAccion({ titulo: 'Este cambio toca otras cosas', texto: impacto.join(' '),
    aceptar: esAdmin() ? (desde ? 'Programar igual' : 'Publicar igual') : 'Enviar igual' }))) return;
  boton.disabled = true; msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    const accion = e.nuevo ? 'crear' : e.volverActivo ? 'activar' : 'editar';
    const r = await _cfgGuardarCambio(sede, { Id: e.id, Tipo: e.tipo, Datos: listo.datos }, { accion, versionBase: e.versionBase, motivo, desde });
    if (e.borrador) await _cfgCerrarBorrador(sede, e.borrador, 'Usado').catch(() => { /* el borrador queda; se descarta a mano */ });
    _cfgEdicion = null;
    renderConfiguracion();
    aviso(!r.publicado ? `Quedó como propuesta ${r.codigo}: un administrador la revisa.`
      : r.desde ? `Programado (versión ${r.version}): entra en vigor el ${_cfgFechaHora(r.desde)} y hasta entonces rige lo de ahora.`
        : `Publicado (versión ${r.version}). Ya se ve en Reportes.`, 'exito');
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
  if (!_govPuedeCambiar(item.Tipo, sede)) { aviso(_govMensajeSinPermiso(item.Tipo), 'error'); return; }
  const archivar = item.Estado !== 'Archivado';
  const esBase = item.Tipo === 'formato' && item.Datos.base;
  const titulo = archivar ? (esBase ? `¿Volver al formato original de "${item.Nombre}"?` : `¿Archivar "${item.Nombre}"?`) : `¿Volver a activar "${item.Nombre}"?`;
  const texto = archivar
    ? (esBase ? 'Los cambios hechos en la app dejan de aplicarse; quedan en el historial.' : item.Tipo === 'pestana'
      ? 'La pestaña sale de Reportes y de Variables. Sus lecturas no se borran.' : item.Tipo === 'plantilla'
      ? 'Deja de salir en Nueva orden. Las órdenes que se hicieron con ella no cambian.' : item.Tipo === 'alerta'
      ? 'Deja de mandar correos.' : AUTO_TIPOS.includes(item.Tipo) || ACT_TIPOS.includes(item.Tipo) || INF_TIPOS.includes(item.Tipo) || GOV_TIPOS.includes(item.Tipo) ? 'Deja de aplicarse.' : 'El formato sale de Reportes. Sus lecturas no se borran.')
    : item.Tipo === 'plantilla' ? 'Vuelve a salir en Nueva orden.' : item.Tipo === 'alerta' ? 'Vuelve a mandar correos.'
      : AUTO_TIPOS.includes(item.Tipo) || ACT_TIPOS.includes(item.Tipo) || INF_TIPOS.includes(item.Tipo) || GOV_TIPOS.includes(item.Tipo) ? 'Vuelve a aplicarse.' : 'Vuelve a salir en Reportes.';
  const impacto = archivar ? _cfgImpacto(sede, { Id: id, Tipo: item.Tipo, Datos: item.Datos, Estado: 'Archivado' }, item.Datos) : [];
  if (!(await confirmarAccion({ titulo, texto: [texto].concat(impacto).join(' ') + (esAdmin() ? '' : ' Queda como propuesta hasta que un administrador la apruebe.'),
    aceptar: archivar ? 'Archivar' : 'Activar', peligro: archivar }))) return;
  try {
    const r = await _cfgGuardarCambio(sede, { Id: id, Tipo: item.Tipo, Datos: item.Datos, Estado: archivar ? 'Archivado' : 'Activo' },
      { accion: archivar ? 'archivar' : 'activar', versionBase: item.Version, motivo: '' });
    renderConfiguracion();
    aviso(r.publicado ? (archivar ? 'Archivado.' : 'Activado de nuevo.') : `Quedó como propuesta ${r.codigo}.`, 'exito');
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}

/* ── Análisis de impacto ──
   Lo que un cambio toca fuera de su propio formulario, para decirlo ANTES
   de publicarlo (o al revisar la propuesta): variables que dejan de pedirse
   y sus lecturas, alertas que se quedan sin variable, equipos que salen,
   variables que pasan a ser obligatorias, valores de una lista que están en
   uso, formatos que usan una variable de la biblioteca. Son avisos: no
   bloquean nada. */

/** Lo que rige hoy del elemento que se edita (null si es nuevo). */
function _cfgAntesDeEdicion(sede, e) {
  const item = _cfgItem(sede, e.id);
  if (item) return _cfgUltimosDatos(item);
  if (e.tipo === 'formato' && e.datos.base) return _cfgDesdeFormatoCodigo(e.datos.base, e.datos.pestana);
  return null;
}

function _cfgImpacto(sede, { Id, Tipo, Datos, Estado = 'Activo' }, antes) {
  if (!antes) return [];
  try {
    if (Tipo === 'formato') return _cfgImpactoFormato(sede, antes, Datos, Estado);
    if (Tipo === 'lista') return _cfgImpactoLista(antes, Datos, Estado);
    if (Tipo === 'variable') {
      const usos = _cfgUsosVariable(sede, Id);
      return usos.length ? [`La usan ${usos.length === 1 ? 'el formato' : usos.length + ' formatos:'} ${usos.join(', ')}. Cada formato guarda su copia: este cambio no los toca (si se quiere allá, se cambia en cada uno).`] : [];
    }
    if (Tipo === 'pestana' && Estado === 'Archivado') {
      const n = _cfgFormatosDePestana(sede, _cfgClavePestana({ Id })).length;
      return n ? [`Con ella salen de Reportes sus ${n === 1 ? 'un formato' : n + ' formatos'}.`] : [];
    }
  } catch (e) { console.warn('Impacto:', e.message); }
  return [];
}

/** Cuántas lecturas guardadas tiene una columna (null si la pestaña no se ha cargado). */
function _cfgLecturasCon(clavePestana, col) {
  const filas = typeof _lecturasFormato === 'object' ? _lecturasFormato[clavePestana] : null;
  return Array.isArray(filas) ? filas.filter(r => String(r[col] ?? '').trim() !== '').length : null;
}

function _cfgImpactoFormato(sede, antes, d, estado) {
  const out = [];
  const archivado = estado === 'Archivado';
  const quedan = new Set(archivado ? [] : d.campos.filter(c => !c.archivado).map(c => c.col));
  const salen = antes.campos.filter(c => !c.archivado && !quedan.has(c.col));
  if (!archivado) {
    salen.forEach(c => {
      const n = _cfgLecturasCon(d.pestana, c.col);
      out.push(`"${_cfgNombreCampo(c)}" deja de pedirse${n ? ` (tiene ${n} lectura${n === 1 ? '' : 's'} guardada${n === 1 ? '' : 's'}: se conservan)` : ''}.`);
    });
  }
  const equiposFuera = archivado ? antes.equipos : antes.equipos.filter(x => !d.equipos.includes(x));
  if (equiposFuera.length) {
    const lista = equiposFuera.slice(0, 6).join(', ') + (equiposFuera.length > 6 ? ` y ${equiposFuera.length - 6} más` : '');
    out.push(`${equiposFuera.length === 1 ? 'Se queda' : 'Se quedan'} sin este formulario: ${lista} (si no están en otro formato de la pestaña, ya no se les anotan lecturas ahí).`);
  }
  const p = typeof _pestanaFormato === 'function' ? _pestanaFormato(d.pestana) : null;
  const colsSalen = new Set((archivado ? antes.campos : salen).map(c => c.col));
  _cfgActivos(sede, 'alerta').map(x => x.Datos).filter(a => colsSalen.has(a.col) && (!p || a.hoja === p.hoja))
    .forEach(a => out.push(`La alerta "${a.nombre}" usa una variable que sale: deja de avisar.`));
  if (!archivado) {
    const antesObligatorias = new Set(antes.campos.filter(c => c.requerido && !c.archivado).map(c => c.col));
    d.campos.filter(c => c.requerido && !c.archivado && !antesObligatorias.has(c.col))
      .forEach(c => out.push(`"${_cfgNombreCampo(c)}" pasa a ser obligatoria: no se guarda una lectura sin ella.`));
  }
  return out;
}

/** Un valor que se archiva y que ya usan órdenes: se dice cuántas (no
 *  cambian; solo deja de ofrecerse para las nuevas). */
function _cfgImpactoLista(antes, d, estado) {
  const quedan = new Set(estado === 'Archivado' ? [] : d.valores);
  const quitados = antes.valores.filter(v => !quedan.has(v));
  if (!quitados.length || d.lista !== 'tiposOrden' || typeof allOrdenes === 'undefined') return [];
  const n = allOrdenes.filter(o => quitados.includes(o.TipoMantenimiento)).length;
  return n ? [`${n === 1 ? 'Una orden tiene' : n + ' órdenes tienen'} ${quitados.length === 1 ? 'el tipo' : 'los tipos'} ${quitados.join(', ')}: no cambia${n === 1 ? '' : 'n'}, pero deja${quitados.length === 1 ? '' : 'n'} de ofrecerse para las nuevas.`] : [];
}

/* ── Borradores ──
   Un cambio a medias se guarda como borrador (en CfgPropuestas, con código
   BR-…): solo lo ve quien lo hizo, no lo revisa nadie y se sigue cuando se
   quiera. Al publicarlo o enviarlo para aprobación queda "Usado". */

function _cfgNombreBorrador(e) {
  const d = e.datos || {};
  if (['sla', 'cierre', 'activos', 'fallas', 'pdf', 'permisos'].includes(e.tipo)) return CFG_TIPOS[e.tipo];
  const nombre = e.tipo === 'lista' ? LISTAS_EDITABLES[d.lista]?.titulo : e.tipo === 'variable' ? (d.campos?.[0]?.label) : (d.titulo || d.nombre || d.label);
  return _cfgTexto(nombre, 80) || `${CFG_TIPOS[e.tipo]} sin nombre`;
}

async function cfgGuardarBorrador() {
  const e = _cfgEdicion;
  if (!e) return;
  const sede = operacionActual;
  const msg = document.getElementById('cfgEditorMsg');
  if (!_govPuedeCambiar(e.tipo, sede)) { msg.style.color = 'var(--danger)'; msg.textContent = _govMensajeSinPermiso(e.tipo); return; }
  const estado = JSON.stringify({ ...e, publicados: e.publicados ? [...e.publicados] : [], vistaCelular: false });
  if (estado.length > 48000) { msg.style.color = 'var(--danger)'; msg.textContent = 'Es demasiado grande para guardarlo como borrador.'; return; }
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando el borrador…';
  try {
    e.borrador = await _cfgGuardarFilaBorrador(sede, e, estado);
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = `Borrador ${e.borrador} guardado. Solo lo ves tú; lo sigues desde "${esAdmin() ? 'Por aprobar' : 'Mis propuestas'}".`;
  } catch (err) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo guardar el borrador: ' + err.message;
  }
}

async function _cfgGuardarFilaBorrador(sede, e, estado) {
  const cols = await asegurarHoja(CFG_HOJA_PROPUESTAS, CFG_COLS_PROPUESTAS);
  const actual = _cfgDe(sede);
  const filas = actual.filas?.propuestas || [];
  const yaEsta = e.borrador && filas.some(f => f.Codigo === e.borrador);
  const fila = { Codigo: yaEsta ? e.borrador : _codigoConsecutivoUnico('BR', filas, 4), Id: e.id, Tipo: e.tipo, Nombre: _cfgNombreBorrador(e),
    Accion: e.nuevo ? 'crear' : 'editar', Datos: estado, VersionBase: e.versionBase || 0, Motivo: '', Estado: 'Borrador', Por: _cfgUsuario(),
    Fecha: new Date().toISOString(), RevisadoPor: '', FechaRevision: '', Nota: '' };
  if (yaEsta) await _actualizarFilaPorClave(CFG_HOJA_PROPUESTAS, CFG_COLS_PROPUESTAS, 'Codigo', fila.Codigo, fila);
  else await appendHoja(CFG_HOJA_PROPUESTAS, [_filaSegunEncabezados(cols, fila)]);
  _invalidarCacheHoja(CFG_HOJA_PROPUESTAS);
  const plana = _cfgFilaPlana(fila, CFG_COLS_PROPUESTAS);
  _cfgGuardarLocal(sede, actual.filas?.publicada || [], yaEsta ? filas.map(f => f.Codigo === fila.Codigo ? plana : f) : filas.concat([plana]));
  return fila.Codigo;
}

function _cfgCerrarBorrador(sede, codigo, estado) {
  return _cfgMarcarPropuesta(sede, codigo, { Estado: estado, FechaRevision: new Date().toISOString() });
}

function _cfgMisBorradores(sede) {
  const yo = _cfgUsuario();
  return (_cfgDe(sede).borradores || []).filter(b => b.Por === yo).sort((a, b) => String(b.Fecha).localeCompare(String(a.Fecha)));
}

function cfgSeguirBorrador(codigo) {
  const sede = operacionActual;
  const b = _cfgMisBorradores(sede).find(x => x.Codigo === codigo);
  if (!b) return;
  const e = JSON.parse(JSON.stringify(b.edicion));
  const sub = { pestana: 'formatos', formato: 'formatos', variable: 'biblioteca', lista: 'listas', plantilla: 'plantillas', alerta: 'alertas',
    regla: 'automatizacion', sla: 'automatizacion', cierre: 'automatizacion', activos: 'activos', fallas: 'activos', pdf: 'informes', kpi: 'informes', permisos: 'gobierno' }[b.Tipo];
  Object.assign(e, { tipo: b.Tipo, sub, borrador: b.Codigo, publicados: new Set(Array.isArray(e.publicados) ? e.publicados : []), nuevo: !!e.nuevo,
    versionBase: parseInt(e.versionBase, 10) || 0 });
  const item = _cfgItem(sede, e.id);
  // Si después se publicó otra versión, el borrador sigue sobre ella (para
  // poder enviarlo), pero se avisa: lo de esa versión no está en el borrador.
  if (item && item.Version !== e.versionBase) {
    aviso(`Ojo: después de este borrador se publicó la versión ${item.Version}. Lo que se cambió ahí no está en el borrador: si lo publicas así, lo reemplaza.`, 'advertencia');
    e.versionBase = item.Version;
  }
  _cfgEdicion = e;
  try { cfgMostrarSubTab(sub); } catch (err) {
    _cfgEdicion = null;
    renderConfiguracion();
    aviso('Ese borrador está dañado y no se puede abrir: descártalo.', 'error');
  }
}

async function cfgDescartarBorrador(codigo) {
  if (!(await confirmarAccion({ titulo: `¿Descartar el borrador ${codigo}?`, texto: 'Se pierde lo que tenía.', aceptar: 'Descartar', peligro: true }))) return;
  try {
    await _cfgCerrarBorrador(operacionActual, codigo, 'Descartado');
    renderConfiguracion();
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}

function _cfgHtmlBorradores(sede) {
  const lista = _cfgMisBorradores(sede);
  if (!lista.length) return '';
  return html`
    <h3 class="cfg-h3">Mis borradores (${lista.length})</h3>
    <p class="cap-sub cfg-p">Cambios a medias: solo los ves tú y nadie los revisa hasta que los envíes${esAdmin() ? ' o los publiques' : ''}.</p>
    <div class="cfg-borradores">${lista.map(b => html`
      <div class="cfg-borrador">
        <span><b>${b.Nombre}</b> <span class="cfg-sub">${CFG_TIPOS[b.Tipo]} · ${b.Codigo} · ${fmtFecha(b.Fecha)}</span></span>
        <span class="cfg-cabeza-acciones">
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgSeguirBorrador(${html.arg(b.Codigo)})">Seguir</button>
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgDescartarBorrador(${html.arg(b.Codigo)})">Descartar</button>
        </span>
      </div>`)}</div>`;
}

/* ── Formato desde Excel ──
   Un editor o un admin sube un Excel (.xlsx) o un CSV y la app arma el
   formato para revisarlo en el constructor (no se publica solo). Entiende
   dos clases de archivo:
     • una FICHA del formato: una fila por variable, con su nombre y su tipo
       (como Libro1.xlsx: "Columna | Tipo | Opciones", "FORMATO PARA
       CA3/CB1/CB2"); los tipos de SharePoint (Número, Elección, Sí/No,
       Una línea de texto…) pasan a los del constructor;
     • una EXPORTACIÓN de lecturas: una columna por variable y una fila por
       lectura; el tipo sale de los valores (todos números → número; pocos
       valores que se repiten → lista con esas opciones).
   En los dos, las columnas de control (fecha, hora, técnico, equipo, ID,
   creado por…) no son variables, la unidad sale del nombre ("Presión
   [psi]", "Temp (°C)"), y los equipos del archivo se buscan en la lista de
   la sede. Si las variables vienen por equipo ("CA1 - Amperaje L1", "CA2 -
   Amperaje L1"…), se juntan: las variables una vez y los equipos aparte. */

const _CFG_META = new Set(['id', 'idejecucion', 'ejecucion', 'fecha', 'hora', 'fechayhora', 'fechahora', 'equipo', 'equipos', 'compresor', 'tecnico',
  'tecnicofinalizacion', 'tecnicoinicio', 'operario', 'responsable', 'title', 'titulo', 'creado', 'creadopor', 'modificado', 'modificadopor', 'created',
  'createdby', 'modified', 'modifiedby', 'author', 'autor', 'editor', 'elemento', 'tipodeelemento', 'ruta', 'path', 'codigo', 'registradopor',
  'fecharegistro', 'formato', 'estadodelregistro']);
const _cfgClaveTexto = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** "PRESION SISTEMA (psi)" → { label: 'PRESION SISTEMA', unidad: 'psi' }. */
function _cfgSepararUnidad(nombre) {
  const t = _cfgTexto(nombre, 80);
  const m = /^(.*?)\s*[[(]([^\])]{1,12})[\])]\s*$/.exec(t);
  return m && m[1] ? { label: m[1], unidad: m[2].trim() } : { label: t, unidad: '' };
}

/** El tipo del constructor para un tipo de columna de SharePoint o Excel
 *  ('' si no es una variable: fechas, búsquedas, personas). */
function _cfgTipoDeTexto(tipo) {
  const k = _cfgClaveTexto(tipo);
  if (/^(numero|number|moneda|currency|decimal|entero|integer)/.test(k)) return 'numero';
  if (/^(eleccion|choice|opcion|opciones|lista|seleccion|desplegable)/.test(k)) return 'lista';
  if (/^(sino|yesno|booleano|boolean|verdaderofalso)/.test(k)) return 'sino';
  if (/^(fecha|date|hora|time|busqueda|lookup|persona|person|usuario|user)/.test(k)) return '';
  return 'texto';
}

/** "CA3/CB1/CB2", "Alto, Medio; Bajo" → ['CA3', 'CB1', 'CB2']. */
function _cfgPartirOpciones(texto) {
  return _cfgListaTextos(String(texto || '').split(/[/,;|\n]+/), 40, 30);
}

function _cfgEsNumero(v) { return /^-?\d+(?:[.,]\d+)?$/.test(String(v).trim()); }

/** Analiza una hoja: { titulo, modo, campos, equiposArchivo, avisos } o null
 *  si no se ve ninguna variable. */
function _cfgAnalizarHojaFormato(hoja) {
  const filas = hoja.filas || [];
  if (!filas.length) return null;
  // ¿Es una ficha? Una fila con "Columna"/"Variable"/"Campo"/"Nombre" y "Tipo".
  let iFicha = -1, cNombre = -1, cTipo = -1;
  for (let i = 0; i < Math.min(filas.length, 15) && iFicha < 0; i++) {
    const claves = filas[i].map(_cfgClaveTexto);
    const n = claves.findIndex(k => /^(columna|variable|campo|nombre|parametro)/.test(k));
    const t = claves.findIndex(k => /^tipo/.test(k));
    if (n >= 0 && t >= 0 && n !== t) { iFicha = i; cNombre = n; cTipo = t; }
  }
  const r = iFicha >= 0 ? _cfgLeerFicha(filas, iFicha, cNombre, cTipo) : _cfgLeerExportacion(filas);
  if (!r || !r.campos.length) return null;
  _cfgJuntarPorEquipo(r);
  r.titulo = _cfgTexto(hoja.nombre, 60) || 'Formato';
  return r;
}

/** Un número de una celda, con coma o punto ('' si no es un número). */
function _cfgNumeroDeCelda(v) { return _cfgEsNumero(v) ? String(v).trim().replace(',', '.') : ''; }

/** Una ficha: una fila por variable. */
function _cfgLeerFicha(filas, iEnc, cNombre, cTipo) {
  const enc = filas[iEnc].map(_cfgClaveTexto);
  const col = re => enc.findIndex(k => re.test(k));
  const c = { opc: col(/^opcion/), req: col(/^(requerid|obligator)/), uni: col(/^unidad/), grupo: col(/^(grupo|seccion)/),
    min: col(/^(minimo|min|normaldesde|desde)$/), max: col(/^(maximo|max|normalhasta|hasta)$/) };
  const avisos = [];
  let equiposArchivo = [];
  // "FORMATO PARA | CA3/CB1/CB2" (en cualquier fila de arriba).
  filas.slice(0, iEnc).forEach(f => f.forEach((celda, j) => {
    if (/^formatopara/.test(_cfgClaveTexto(celda))) equiposArchivo = equiposArchivo.concat(_cfgPartirOpciones(f.slice(j + 1).find(Boolean)));
  }));
  const campos = [];
  filas.slice(iEnc + 1).forEach(f => {
    const nombre = _cfgTexto(f[cNombre], 80);
    const clave = _cfgClaveTexto(nombre);
    if (!clave) return;
    if (clave === 'equipo' || clave === 'equipos') { if (c.opc >= 0) equiposArchivo = equiposArchivo.concat(_cfgPartirOpciones(f[c.opc])); return; }
    if (_CFG_META.has(clave)) return;
    const campo = _cfgCampoDeFicha(f, nombre, _cfgTipoDeTexto(f[cTipo]), c);
    if (campo.aviso) avisos.push(campo.aviso);
    if (campo.tipo) campos.push(campo);
  });
  return { modo: 'ficha', campos, equiposArchivo: _cfgListaTextos(equiposArchivo, 60, 300), avisos };
}

/** Una fila de la ficha como variable del constructor. */
function _cfgCampoDeFicha(f, nombre, tipo, c) {
  if (!tipo) return {}; // fechas, búsquedas, personas: los pone la app
  const { label, unidad } = _cfgSepararUnidad(nombre);
  let opciones = tipo === 'lista' && c.opc >= 0 ? _cfgPartirOpciones(f[c.opc]) : [];
  let aviso = '';
  if (tipo === 'lista' && opciones.length < 2) {
    aviso = `"${label}" es una lista sin opciones en el archivo: quedó como texto; ponle sus opciones en el constructor.`;
    tipo = 'texto'; opciones = [];
  }
  const numero = tipo === 'numero';
  return { label, tipo, opciones, aviso,
    unidad: numero ? (_cfgTexto(c.uni >= 0 ? f[c.uni] : '', 12) || unidad) : '',
    grupo: c.grupo >= 0 ? _cfgTexto(f[c.grupo], 40) : '',
    requerido: c.req >= 0 && /^(si|yes|x|true|verdadero|1|obligatori)/.test(_cfgClaveTexto(f[c.req])),
    min: numero && c.min >= 0 ? _cfgNumeroDeCelda(f[c.min]) : '', max: numero && c.max >= 0 ? _cfgNumeroDeCelda(f[c.max]) : '' };
}

/** Una exportación: una columna por variable, una fila por lectura. */
function _cfgLeerExportacion(filas) {
  const iEnc = filas.findIndex(f => f.filter(Boolean).length >= 2);
  if (iEnc < 0) return null;
  const datos = filas.slice(iEnc + 1);
  const avisos = [];
  let equiposArchivo = [];
  const campos = [];
  filas[iEnc].forEach((nombre, j) => {
    const clave = _cfgClaveTexto(nombre);
    if (!clave) return;
    const valores = datos.map(f => String(f[j] ?? '').trim()).filter(Boolean);
    if (['equipo', 'equipos', 'compresor', 'title', 'titulo'].includes(clave)) { equiposArchivo = equiposArchivo.concat(valores); return; }
    if (_CFG_META.has(clave)) return;
    const { label, unidad } = _cfgSepararUnidad(nombre);
    const { tipo, opciones } = _cfgTipoDeValores(valores);
    if (!valores.length) avisos.push(`"${label}" no trae datos: quedó como número; cámbialo si no lo es.`);
    campos.push({ label, unidad: tipo === 'numero' ? unidad : '', tipo, opciones, grupo: '', requerido: false, min: '', max: '' });
  });
  return { modo: 'lecturas', campos, equiposArchivo: _cfgListaTextos(equiposArchivo, 60, 300), avisos };
}

/** El tipo de una columna por sus valores: todos números → número; Sí/No;
 *  pocos valores que se repiten → lista (la opción más usada primero). */
function _cfgTipoDeValores(valores) {
  if (!valores.length || valores.every(_cfgEsNumero)) return { tipo: 'numero', opciones: [] };
  const distintos = [...new Set(valores)];
  if (distintos.every(v => /^(si|sí|no|yes)$/i.test(v))) return { tipo: 'sino', opciones: [] };
  if (distintos.length >= 2 && distintos.length <= 12 && distintos.length < valores.length) {
    const veces = v => valores.filter(x => x === v).length;
    return { tipo: 'lista', opciones: distintos.sort((a, b) => veces(b) - veces(a)) };
  }
  return { tipo: 'texto', opciones: [] };
}

/** "CA1 - Amperaje L1", "CA2 - Amperaje L1"…: las mismas variables para
 *  varios equipos. Se dejan una vez, y los equipos pasan a la lista. */
function _cfgJuntarPorEquipo(r) {
  const partes = r.campos.map(c => /^([A-Za-z]{1,6}\d{1,4}[A-Za-z]?)\s*[-–:]\s*(.+)$/.exec(c.label));
  if (partes.some(m => !m)) return;
  const porEquipo = {};
  partes.forEach((m, i) => { const eq = m[1].toUpperCase(); (porEquipo[eq] = porEquipo[eq] || []).push({ ...r.campos[i], label: m[2].trim() }); });
  const equipos = Object.keys(porEquipo);
  if (equipos.length < 2) return;
  const firma = l => l.map(c => _cfgClaveTexto(c.label) + ':' + c.tipo).join('|');
  if (equipos.some(e => firma(porEquipo[e]) !== firma(porEquipo[equipos[0]]))) {
    r.avisos.push('Las variables cambian de un equipo a otro: quedaron las del primero (' + equipos[0] + '). Revisa las de los demás.');
  }
  r.campos = porEquipo[equipos[0]];
  r.equiposArchivo = _cfgListaTextos(r.equiposArchivo.concat(equipos), 60, 300);
}

let _cfgImportacion = null; // { archivo, hojas: [{ nombre, r }] }

/** El archivo elegido en "Crear desde Excel o CSV": se leen sus hojas. */
async function cfgFormatoDesdeExcel(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const hojas = await _leerHojasDeArchivo(file);
    const sinExtension = file.name.replace(/\.(xlsx|csv)$/i, '');
    const leidas = hojas.map(h => {
      const nombre = hojas.length > 1 && h.nombre ? h.nombre : sinExtension;
      return { nombre, r: _cfgAnalizarHojaFormato({ ...h, nombre }) };
    }).filter(h => h.r);
    if (!leidas.length) { aviso('No encontré variables en ese archivo. Sirve una ficha (Columna y Tipo) o una exportación de lecturas (una columna por variable).', 'error'); return; }
    _cfgImportacion = { archivo: file.name, hojas: leidas };
    _cfgEdicion = null;
    if (leidas.length === 1) { cfgUsarHojaExcel(0); return; }
    renderCfgFormatos();
  } catch (e) {
    aviso('No se pudo leer el archivo: ' + e.message, 'error');
  }
}

/** Arma el formato con una hoja del archivo y lo abre en el constructor. */
function cfgUsarHojaExcel(i) {
  const h = _cfgImportacion && _cfgImportacion.hojas[i];
  if (!h) return;
  const sede = operacionActual;
  const pestanas = _cfgPestanasParaEditar(sede).filter(p => !p.archivada);
  const enSede = _cfgEquiposDeSede(sede).flatMap(g => g.equipos);
  const buscar = eq => enSede.find(x => x.toUpperCase() === eq.toUpperCase()) || enSede.find(x => x.toUpperCase().startsWith(eq.toUpperCase() + ' '));
  const equipos = [], sinSede = [];
  h.r.equiposArchivo.forEach(eq => { const x = buscar(eq); if (!x) sinSede.push(eq); else if (!equipos.includes(x)) equipos.push(x); });
  const id = _cfgNuevoId();
  const prefijo = 'C' + id.slice(4, 8);
  const nombres = h.r.campos.map(c => _cfgClaveTexto(c.label));
  // El estado y las observaciones van siempre, salvo que el archivo ya los traiga.
  const estado = nombres.some(n => /^estado(delequipo|equipo)?$/.test(n)) ? [] : [{ col: prefijo + 'Estado', label: 'Estado del equipo', grupo: 'Estado', tipo: 'estado', unidad: '', opciones: [], requerido: true, archivado: false }];
  const obs = nombres.some(n => /^(observacion|comentario|informacioncomplementaria|nota)/.test(n)) ? []
    : [{ col: prefijo + 'Observaciones', label: 'Observaciones', grupo: 'Observaciones', tipo: 'texto', unidad: '', opciones: [], requerido: false, archivado: false }];
  _cfgEdicion = { sub: 'formatos', tipo: 'formato', id, nuevo: true, versionBase: 0, publicados: new Set(),
    origen: { archivo: _cfgImportacion.archivo, hoja: h.nombre, modo: h.r.modo, avisos: h.r.avisos.slice(), sinSede },
    datos: { titulo: h.r.titulo, pestana: (pestanas[0] || {}).key || '', base: '', prefijo, equipos,
      campos: estado.concat(h.r.campos.map(c => ({ col: '', label: c.label, grupo: c.grupo || 'Variables', tipo: c.tipo, unidad: c.unidad, opciones: c.opciones,
        requerido: c.requerido, min: c.min, max: c.max, archivado: false, nueva: true })), obs) } };
  _cfgImportacion = null;
  renderCfgFormatos();
}

function cfgCancelarImportacion() {
  _cfgImportacion = null;
  renderCfgFormatos();
}

/** Las hojas del archivo, para elegir con cuál armar el formato. */
function _cfgHtmlImportacion() {
  const imp = _cfgImportacion;
  return html`
    <div class="card"><div class="card-head">Crear un formato desde ${imp.archivo}</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">El archivo tiene varias hojas con variables. Elige con cuál armar el formato (después se puede repetir con otra).</p>
        <div class="desplazable"><table class="tabla-datos cfg-tabla">
          <thead><tr><th>Hoja</th><th>Variables</th><th>Equipos del archivo</th><th class="cfg-der"><span class="solo-lector">Acciones</span></th></tr></thead>
          <tbody>${imp.hojas.map((h, i) => html`<tr><td class="cfg-fuerte">${h.nombre}<br><span class="cfg-sub">${h.r.modo === 'ficha' ? 'Ficha del formato' : 'Lecturas exportadas'}</span></td>
            <td>${h.r.campos.length}: <span class="cfg-sub">${h.r.campos.slice(0, 6).map(c => c.label).join(', ')}${h.r.campos.length > 6 ? '…' : ''}</span></td>
            <td>${h.r.equiposArchivo.join(', ') || '—'}</td>
            <td class="cfg-der"><button type="button" class="btn btn-primary btn-sm" data-onclick="cfgUsarHojaExcel(${i})">Armar el formato</button></td></tr>`)}</tbody>
        </table></div>
        <div class="cfg-acciones" style="margin-top:12px"><button type="button" class="btn btn-ghost" data-onclick="cfgCancelarImportacion()">Cancelar</button></div>
      </div></div>`;
}

/** El aviso de arriba del constructor cuando el formato salió de un archivo. */
function _cfgHtmlOrigenExcel(o) {
  const hoja = o.hoja && o.hoja !== o.archivo.replace(/\.(xlsx|csv)$/i, '') ? ' — hoja ' + o.hoja : '';
  return html`<div class="cfg-aviso cfg-origen">
    <b>Armado desde ${o.archivo}${hoja}</b> (${o.modo === 'ficha' ? 'ficha del formato' : 'lecturas exportadas'}).
    Revisa el nombre, la pestaña, los equipos y cada variable antes de ${esAdmin() ? 'publicar' : 'enviarlo'}.
    ${o.sinSede.length ? html`<br>Estos equipos del archivo no están en la lista de la operación (se agregan en Histórico por Equipo → "Equipos y técnicos de la operación"): <b>${o.sinSede.join(', ')}</b>.` : ''}
    ${o.avisos.length ? html`<ul>${o.avisos.map(a => html`<li>${a}</li>`)}</ul>` : ''}
  </div>`;
}

/* ── Biblioteca de variables ──
   Las variables que se repiten en muchos formatos ("Presión de descarga
   [psi]", con su rango normal, sus límites y su ayuda) se definen una vez
   aquí y se agregan a cada formato desde "+ Desde la biblioteca". La
   variable queda copiada en el formato (cambiarla en la biblioteca no
   cambia los formatos ya publicados) y enlazada, para saber dónde se usa. */

function _cfgUsosVariable(sede, id) {
  return _cfgActivos(sede, 'formato').filter(f => f.Datos.campos.some(c => c.ref === id && !c.archivado)).map(f => f.Datos.titulo);
}

function renderCfgBiblioteca() {
  const cont = document.getElementById('cfgBiblioteca');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'biblioteca') {
    const e = _cfgEdicion;
    cont.innerHTML = String(html`
      <div class="card"><div class="card-head">${e.nuevo ? 'Nueva variable de la biblioteca' : 'Cambiar la variable'}</div>
        <div class="card-body relleno-18">
          <p class="cap-sub cfg-p">Lo que se defina aquí (nombre, unidad, rango normal, límites, ayuda) se copia a cada formato que la use.${e.nuevo ? '' : ' Cambiarla aquí no cambia los formatos ya publicados.'}</p>
          <div class="cfg-campos">${_cfgHtmlCampo(e.datos.campos[0], 0, 0, 1)}</div>
          ${_cfgHtmlPieEditor()}
        </div></div>`);
    return;
  }
  const sede = operacionActual;
  const todas = _cfgDe(sede).publicada.filter(x => x.Tipo === 'variable').sort((a, b) => a.Nombre.localeCompare(b.Nombre, 'es'));
  cont.innerHTML = String(html`
    <p class="cap-sub cfg-p">Las variables que se repiten en muchos formatos se definen una sola vez, con su unidad, rango normal, límites y ayuda. Después se agregan a cada formato con "+ Desde la biblioteca": así todas se llaman igual y se pueden comparar.</p>
    <div class="cfg-acciones"><button type="button" class="btn btn-primary" data-onclick="cfgNuevaVariable()">Nueva variable${esAdmin() ? '' : ' (queda como propuesta)'}</button></div>
    ${todas.length ? html`<div class="card"><div class="card-body relleno-14"><div class="desplazable"><table class="tabla-datos cfg-tabla">
      <thead><tr><th>Variable</th><th>Tipo</th><th>Normal</th><th>Límites</th><th>Se usa en</th><th>Estado</th><th class="cfg-der">Acciones</th></tr></thead>
      <tbody>${todas.map(it => { const v = it.Datos, usos = _cfgUsosVariable(sede, it.Id); return html`<tr${it.Estado === 'Archivado' ? html.crudo(' class="cfg-fila-archivada"') : ''}>
        <td class="cfg-fuerte">${it.Nombre}${v.ayuda ? html`<br><span class="cfg-sub">${v.ayuda}</span>` : ''}</td>
        <td>${CFG_TIPOS_CAMPO[v.tipo]}${v.opciones.length ? html`<br><span class="cfg-sub">${v.opciones.join(', ')}</span>` : ''}</td>
        <td>${_cfgTextoRango(v.min, v.max) || '—'}</td>
        <td>${v.minDuro != null || v.maxDuro != null ? _cfgTextoRango(v.minDuro, v.maxDuro) : '—'}</td>
        <td>${usos.length ? usos.join(', ') : html`<span class="cfg-sub">ningún formato</span>`}</td>
        <td>${_cfgHtmlEstadoItem(sede, it)}</td>
        <td class="cfg-der cfg-nowrap">${it.Estado === 'Archivado' ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarVariable(${html.arg(it.Id)})">Cambiar</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(it.Id)})">${it.Estado === 'Archivado' ? 'Volver a activar' : 'Archivar'}</button></td>
      </tr>`; })}</tbody></table></div></div></div>`
      : html`<div class="card"><div class="card-body relleno-18 cap-sub">La biblioteca está vacía.</div></div>`}`);
}

function cfgNuevaVariable() {
  _cfgEdicion = { sub: 'biblioteca', tipo: 'variable', id: _cfgNuevoId(), nuevo: true, versionBase: 0, publicados: new Set(),
    datos: { campos: [{ col: 'Biblioteca', uid: 'Biblioteca', label: '', grupo: 'Variables', tipo: 'numero', unidad: '', opciones: [], requerido: false, archivado: false }] } };
  renderCfgBiblioteca();
}

function cfgEditarVariable(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  _cfgEdicion = { sub: 'biblioteca', tipo: 'variable', id, nuevo: false, versionBase: item.Version, publicados: new Set(),
    datos: { campos: [{ ...JSON.parse(JSON.stringify(_cfgUltimosDatos(item))), uid: 'Biblioteca' }] } };
  renderCfgBiblioteca();
}

function _cfgPrepararVariable(sede, e) {
  const c = e.datos.campos[0];
  const label = _cfgTexto(c.label, 80);
  if (!label) return { error: 'Escribe el nombre de la variable.' };
  if (c.tipo === 'lista' && _cfgListaTextos(c.opciones, 40, 30).length < 2) return { error: 'La lista necesita al menos dos opciones.' };
  const rango = (c.tipo === 'numero' && _cfgErrorRango(c)) || _cfgErrorAvanzado({ ...c, mostrarSi: null }, [c]);
  if (rango) return { error: rango.startsWith('En "') ? rango : 'En la variable, ' + rango };
  const clave = (label + '|' + (c.tipo === 'numero' ? _cfgTexto(c.unidad, 12) : '')).toLowerCase();
  const repetida = _cfgDe(sede).publicada.find(x => x.Tipo === 'variable' && x.Id !== e.id && x.Estado !== 'Archivado'
    && (x.Datos.label + '|' + (x.Datos.tipo === 'numero' ? x.Datos.unidad : '')).toLowerCase() === clave);
  if (repetida) return { error: `Ya hay una variable "${repetida.Nombre}" en la biblioteca.` };
  const datos = _cfgValidarVariable({ ...c, label });
  return datos ? { datos } : { error: 'Revisa la variable: falta algún dato.' };
}

/* ── Listas (pantalla) ── */

function renderCfgListas() {
  const cont = document.getElementById('cfgListas');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'listas') { cont.innerHTML = String(_cfgHtmlEditorLista()); return; }
  const sede = operacionActual;
  cont.innerHTML = String(html`
    <p class="cap-sub cfg-p">Los valores del sistema no se cambian (de ellos dependen filtros, gráficas e informes). Se pueden agregar otros, y uno agregado que ya no se use se archiva: lo que se registró con él lo conserva.</p>
    ${Object.entries(LISTAS_EDITABLES).map(([clave, def]) => {
      const item = _cfgDe(sede).publicada.find(x => x.Tipo === 'lista' && x.Datos.lista === clave);
      const { activos, archivados } = _cfgValoresLista(sede, clave);
      return html`
        <div class="card mb-16">
          <div class="card-head fila-centrada cfg-cabeza"><span class="cfg-cabeza-titulo">${def.titulo}</span>
            <span class="cfg-cabeza-acciones">${item ? _cfgHtmlEstadoItem(sede, item) : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarLista(${html.arg(clave)})">Agregar o archivar</button></span></div>
          <div class="card-body relleno-14">
            <div class="cap-sub">${def.ayuda}</div>
            <div class="cfg-chips">${_cfgBaseLista(clave).map(v => html`<span class="cfg-chip" title="Del sistema">${v}</span>`)}${activos.map(v => html`<span class="cfg-chip cfg-chip-app" title="Agregado en la app">${v}</span>`)}</div>
            ${archivados.length ? html`<div class="cap-sub">Archivados: ${archivados.join(', ')}</div>` : ''}
          </div>
        </div>`;
    })}`);
}

function cfgEditarLista(clave) {
  if (!Object.prototype.hasOwnProperty.call(LISTAS_EDITABLES, clave)) return;
  const sede = operacionActual;
  const item = _cfgDe(sede).publicada.find(x => x.Tipo === 'lista' && x.Datos.lista === clave);
  if (item && _cfgAvisarPendiente(item.Id)) return;
  _cfgEdicion = { sub: 'listas', tipo: 'lista', id: item ? item.Id : _cfgNuevoId(), nuevo: !item, versionBase: item ? item.Version : 0,
    datos: item ? JSON.parse(JSON.stringify(_cfgUltimosDatos(item))) : { lista: clave, valores: [], archivados: [] } };
  _cfgEdicion.publicados = new Set(item ? item.Datos.valores.concat(item.Datos.archivados) : []);
  renderCfgListas();
}

function _cfgHtmlEditorLista() {
  const e = _cfgEdicion, d = e.datos, def = LISTAS_EDITABLES[d.lista];
  return html`
    <div class="card"><div class="card-head">${def.titulo}</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">${def.ayuda}</p>
        <div class="cap-sub">Del sistema (no se cambian):</div>
        <div class="cfg-chips">${_cfgBaseLista(d.lista).map(v => html`<span class="cfg-chip">${v}</span>`)}</div>
        <h3 class="cfg-h3">Agregados</h3>
        ${d.valores.length ? html`<ul class="cfg-valores">${d.valores.map(v => html`<li><span>${v}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgListaQuitar(${html.arg(v)})">${e.publicados.has(v) ? 'Archivar' : 'Quitar'}</button></li>`)}</ul>`
          : html`<div class="cap-sub">Todavía no hay valores agregados.</div>`}
        <div class="cfg-agregar"><input id="cfgListaNuevo" maxlength="40" placeholder="Nuevo valor" aria-label="Nuevo valor" data-onkeydown="if (event.key === 'Enter') cfgListaAgregar()">
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgListaAgregar()">+ Agregar</button></div>
        <div id="cfgListaMsg" class="mensaje-error" role="status"></div>
        ${d.archivados.length ? html`<h3 class="cfg-h3">Archivados</h3><ul class="cfg-valores">${d.archivados.map(v => html`<li><span>${v}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgListaActivar(${html.arg(v)})">Volver a activar</button></li>`)}</ul>` : ''}
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function cfgListaAgregar() {
  const d = _cfgEdicion && _cfgEdicion.datos;
  const input = document.getElementById('cfgListaNuevo');
  if (!d || !input) return;
  const v = _cfgTexto(input.value, 40);
  const msg = document.getElementById('cfgListaMsg');
  if (!v) { msg.textContent = 'Escribe el valor.'; return; }
  const igual = x => x.toLowerCase() === v.toLowerCase();
  if (_cfgBaseLista(d.lista).some(igual) || d.valores.some(igual)) { msg.textContent = `"${v}" ya está en la lista.`; return; }
  const archivado = d.archivados.find(igual);
  if (archivado) { cfgListaActivar(archivado); return; }
  d.valores.push(v);
  _cfgRepintarEditor();
  document.getElementById('cfgListaNuevo')?.focus();
}

function cfgListaQuitar(v) {
  const d = _cfgEdicion.datos;
  d.valores = d.valores.filter(x => x !== v);
  if (_cfgEdicion.publicados.has(v) && !d.archivados.includes(v)) d.archivados.push(v);
  _cfgRepintarEditor();
}

function cfgListaActivar(v) {
  const d = _cfgEdicion.datos;
  d.archivados = d.archivados.filter(x => x !== v);
  if (!d.valores.includes(v)) d.valores.push(v);
  _cfgRepintarEditor();
}

function _cfgPrepararLista(sede, e) {
  const datos = _cfgValidarLista(e.datos);
  if (!datos) return { error: 'Revisa la lista.' };
  const antes = _cfgItem(sede, e.id);
  if (antes && JSON.stringify(antes.Datos) === JSON.stringify(datos)) return { error: 'No hay cambios para guardar.' };
  if (!antes && !datos.valores.length) return { error: 'Agrega al menos un valor.' };
  return { datos };
}

/* ── Plantillas de orden ── */

function renderCfgPlantillas() {
  const cont = document.getElementById('cfgPlantillas');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'plantillas') { cont.innerHTML = String(_cfgHtmlEditorPlantilla()); return; }
  const sede = operacionActual;
  const todas = _cfgDe(sede).publicada.filter(x => x.Tipo === 'plantilla').sort((a, b) => a.Datos.nombre.localeCompare(b.Datos.nombre, 'es'));
  cont.innerHTML = String(html`
    <p class="cap-sub cfg-p">Una plantilla llena "Nueva orden" con la descripción, el tipo, la prioridad y las tareas de un trabajo que se repite (por ejemplo, el cambio de filtros de un compresor). Se elige arriba del formulario y después se completa lo demás.</p>
    <div class="cfg-acciones"><button type="button" class="btn btn-primary" data-onclick="cfgNuevaPlantilla()">Nueva plantilla${esAdmin() ? '' : ' (queda como propuesta)'}</button></div>
    ${todas.length ? html`<div class="card"><div class="card-body relleno-14"><div class="desplazable"><table class="tabla-datos cfg-tabla">
      <thead><tr><th>Plantilla</th><th>Tipo y prioridad</th><th>Equipos</th><th>Tareas</th><th>Estado</th><th class="cfg-der">Acciones</th></tr></thead>
      <tbody>${todas.map(it => html`<tr${it.Estado === 'Archivado' ? html.crudo(' class="cfg-fila-archivada"') : ''}>
        <td class="cfg-fuerte">${it.Datos.nombre}${it.Datos.descripcion ? html`<br><span class="cfg-sub">${it.Datos.descripcion}</span>` : ''}</td>
        <td>${it.Datos.tipo || '—'} · ${it.Datos.prioridad}</td>
        <td>${it.Datos.equipos.length ? it.Datos.equipos.join(', ') : 'Cualquiera'}</td>
        <td>${it.Datos.tareas.length}</td>
        <td>${_cfgHtmlEstadoItem(sede, it)}</td>
        <td class="cfg-der cfg-nowrap">${it.Estado === 'Archivado' ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarPlantilla(${html.arg(it.Id)})">Cambiar</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(it.Id)})">${it.Estado === 'Archivado' ? 'Volver a activar' : 'Archivar'}</button></td>
      </tr>`)}</tbody></table></div></div></div>`
      : html`<div class="card"><div class="card-body relleno-18 cap-sub">Todavía no hay plantillas en esta operación.</div></div>`}`);
}

function cfgNuevaPlantilla() {
  _cfgEdicion = { sub: 'plantillas', tipo: 'plantilla', id: _cfgNuevoId(), nuevo: true, versionBase: 0,
    datos: { nombre: '', descripcion: '', tipo: 'Preventivo', prioridad: 'Media', equipos: [], tareas: [''], observaciones: '' } };
  renderCfgPlantillas();
}

function cfgEditarPlantilla(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  _cfgEdicion = { sub: 'plantillas', tipo: 'plantilla', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))) };
  renderCfgPlantillas();
}

function _cfgHtmlEditorPlantilla() {
  const e = _cfgEdicion, d = e.datos;
  const tipos = [...(document.getElementById('f_tipo')?.options || [])].filter(o => o.value).map(o => o.value);
  if (d.tipo && !tipos.includes(d.tipo)) tipos.push(d.tipo);
  return html`
    <div class="card"><div class="card-head">${e.nuevo ? 'Nueva plantilla de orden' : 'Cambiar la plantilla'}</div>
      <div class="card-body relleno-18">
        <div class="rejilla-campos">
          <div class="field"><label for="cfgPlaNombre">Nombre de la plantilla *</label><input id="cfgPlaNombre" maxlength="60" value="${d.nombre}" placeholder="Cambio de filtros de aire" data-onchange="_cfgEditarValor('nombre', this.value)"></div>
          <div class="field"><label for="cfgPlaDescripcion">Descripción de la orden</label><input id="cfgPlaDescripcion" maxlength="200" value="${d.descripcion}" placeholder="Si se deja vacía, va el nombre" data-onchange="_cfgEditarValor('descripcion', this.value)"></div>
          <div class="field"><label for="cfgPlaTipo">Tipo de mantenimiento</label><select id="cfgPlaTipo" data-onchange="_cfgEditarValor('tipo', this.value)">
            <option value="">Sin tipo</option>${tipos.map(t => html`<option value="${t}"${t === d.tipo ? html.crudo(' selected') : ''}>${t}</option>`)}</select></div>
          <div class="field"><label for="cfgPlaPrioridad">Prioridad</label><select id="cfgPlaPrioridad" data-onchange="_cfgEditarValor('prioridad', this.value)">
            ${CFG_PRIORIDADES.map(p => html`<option value="${p}"${p === d.prioridad ? html.crudo(' selected') : ''}>${p}</option>`)}</select></div>
        </div>
        <h3 class="cfg-h3">Tareas *</h3>
        <ol class="cfg-tareas">${d.tareas.map((t, i) => html`<li>
          <input id="cfgPlaTarea${i}" maxlength="200" value="${t}" aria-label="Tarea ${i + 1}" placeholder="Descripción de la tarea" data-onchange="_cfgTareaValor(${i}, this.value)">
          <button type="button" class="btn btn-ghost btn-sm" aria-label="Subir la tarea ${i + 1}" data-onclick="cfgMoverTarea(${i}, -1)"${i === 0 ? html.crudo(' disabled') : ''}>↑</button>
          <button type="button" class="btn btn-ghost btn-sm" aria-label="Bajar la tarea ${i + 1}" data-onclick="cfgMoverTarea(${i}, 1)"${i === d.tareas.length - 1 ? html.crudo(' disabled') : ''}>↓</button>
          <button type="button" class="btn btn-ghost btn-sm" aria-label="Quitar la tarea ${i + 1}" data-onclick="cfgQuitarTarea(${i})">✕</button></li>`)}</ol>
        <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgAgregarTarea()">+ Agregar tarea</button>
        <h3 class="cfg-h3">Equipos (opcional)</h3>
        <p class="cap-sub cfg-p">Si no eliges ninguno, sirve para cualquier equipo. Con uno solo, ese equipo queda elegido al usarla.</p>
        ${_cfgHtmlEquipos(d.equipos)}
        <div class="field" style="margin-top:12px"><label for="cfgPlaObs">Observaciones (opcional)</label><textarea id="cfgPlaObs" rows="2" maxlength="500" data-onchange="_cfgEditarValor('observaciones', this.value)">${d.observaciones}</textarea></div>
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _cfgTareaValor(i, valor) {
  const d = _cfgEdicion && _cfgEdicion.datos;
  if (d && i >= 0 && i < d.tareas.length) d.tareas[i] = valor;
}

function cfgAgregarTarea() {
  const d = _cfgEdicion.datos;
  if (d.tareas.length >= 60) { aviso('Una plantilla lleva como mucho 60 tareas.', 'info'); return; }
  d.tareas.push('');
  _cfgRepintarEditor();
  document.getElementById('cfgPlaTarea' + (d.tareas.length - 1))?.focus();
}

function cfgQuitarTarea(i) {
  _cfgEdicion.datos.tareas.splice(i, 1);
  if (!_cfgEdicion.datos.tareas.length) _cfgEdicion.datos.tareas.push('');
  _cfgRepintarEditor();
}

function cfgMoverTarea(i, paso) {
  const t = _cfgEdicion.datos.tareas;
  const j = i + paso;
  if (j < 0 || j >= t.length) return;
  [t[i], t[j]] = [t[j], t[i]];
  _cfgRepintarEditor();
}

function _cfgPrepararPlantilla(sede, e) {
  const d = e.datos;
  const nombre = _cfgTexto(d.nombre, 60);
  if (!nombre) return { error: 'Escribe el nombre de la plantilla.' };
  const otras = _cfgDe(sede).publicada.filter(x => x.Tipo === 'plantilla' && x.Id !== e.id && x.Estado !== 'Archivado');
  if (otras.some(x => x.Datos.nombre.toLowerCase() === nombre.toLowerCase())) return { error: `Ya hay una plantilla "${nombre}".` };
  if (!d.tareas.some(t => _cfgTexto(t, 200))) return { error: 'Agrega al menos una tarea.' };
  const datos = _cfgValidarPlantilla({ ...d, nombre });
  return datos ? { datos } : { error: 'Revisa la plantilla: falta algún dato.' };
}

/* ── Alertas por correo ── */

/** Las variables de una pestaña de lecturas que pueden tener alerta: los
 *  números y las listas de sus formatos (sin las archivadas). */
function _cfgVariablesParaAlerta(sede, clavePestana) {
  const p = _pestanasFormatosDe(sede).find(x => x.key === clavePestana);
  if (!p) return [];
  const vistas = new Map();
  _formatosDePestana(p, sede).forEach(f => f.campos.filter(c => !c.archivado && !c.texto && !(c.opciones && c.opciones === ESTADOS_EQUIPO_LECTURA)).forEach(c => {
    if (vistas.has(c.col)) return;
    const m = /^(.*?)\s*\[([^\]]+)\]$/.exec(c.label);
    vistas.set(c.col, { col: c.col, label: m && !c.opciones ? m[1] : c.label, unidad: m && !c.opciones ? m[2] : '', tipoCampo: c.opciones ? 'lista' : 'numero',
      opciones: c.opciones ? c.opciones.slice() : [], rango: c.opciones ? null : _variablesParsearRango(c.hint), formato: f.titulo, equipos: f.equipos });
  }));
  return [...vistas.values()];
}

function renderCfgAlertas() {
  const cont = document.getElementById('cfgAlertas');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'alertas') { cont.innerHTML = String(_cfgHtmlEditorAlerta()); return; }
  const sede = operacionActual;
  const todas = _cfgDe(sede).publicada.filter(x => x.Tipo === 'alerta').sort((a, b) => a.Datos.nombre.localeCompare(b.Datos.nombre, 'es'));
  const hayPestanas = _pestanasConFormularioDe(sede).length > 0;
  cont.innerHTML = String(html`
    <p class="cap-sub cfg-p">Cuando una lectura cumple la condición, llega un correo con el equipo, el valor y un botón para crear la orden de trabajo ya llena. Los correos los manda el script de avisos de la sede (lo instala un administrador una vez).</p>
    ${hayPestanas ? html`<div class="cfg-acciones"><button type="button" class="btn btn-primary" data-onclick="cfgNuevaAlerta()">Nueva alerta${esAdmin() ? '' : ' (queda como propuesta)'}</button></div>`
      : html`<div class="card mb-16"><div class="card-body relleno-18 cap-sub">Las alertas son sobre las lecturas de Reportes: primero crea una pestaña de lecturas con su formato (en "Formatos de lectura").</div></div>`}
    ${todas.length ? html`<div class="card"><div class="card-body relleno-14"><div class="desplazable"><table class="tabla-datos cfg-tabla">
      <thead><tr><th>Alerta</th><th>Cuándo avisa</th><th>Equipos</th><th>A quién</th><th>Estado</th><th class="cfg-der">Acciones</th></tr></thead>
      <tbody>${todas.map(it => { const a = it.Datos; return html`<tr${it.Estado === 'Archivado' ? html.crudo(' class="cfg-fila-archivada"') : ''}>
        <td class="cfg-fuerte">${a.nombre}</td>
        <td>${a.label}: ${_cfgTextoCondicion(a)}<br><span class="cfg-sub">No se repite antes de ${a.horas} h · orden ${a.prioridad}</span></td>
        <td>${a.equipos.length ? a.equipos.join(', ') : 'Todos los de la pestaña'}</td>
        <td>${a.correos.join(', ')}</td>
        <td>${_cfgHtmlEstadoItem(sede, it)}</td>
        <td class="cfg-der cfg-nowrap">${it.Estado === 'Archivado' ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarAlerta(${html.arg(it.Id)})">Cambiar</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(it.Id)})">${it.Estado === 'Archivado' ? 'Volver a activar' : 'Archivar'}</button></td>
      </tr>`; })}</tbody></table></div></div></div>`
      : hayPestanas ? html`<div class="card"><div class="card-body relleno-18 cap-sub">Todavía no hay alertas en esta operación.</div></div>` : ''}`);
}

function cfgNuevaAlerta() {
  const sede = operacionActual;
  const p = _pestanasConFormularioDe(sede)[0];
  if (!p) return;
  _cfgEdicion = { sub: 'alertas', tipo: 'alerta', id: _cfgNuevoId(), nuevo: true, versionBase: 0,
    datos: { nombre: '', pestana: p.key, hoja: p.hoja, col: '', label: '', unidad: '', tipoCampo: 'numero', condicion: 'mayor', valor: '', min: '', max: '',
      opciones: [], equipos: [], correos: [], horas: 12, prioridad: 'Alta' } };
  renderCfgAlertas();
}

function cfgEditarAlerta(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  _cfgEdicion = { sub: 'alertas', tipo: 'alerta', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))) };
  renderCfgAlertas();
}

function _cfgHtmlEditorAlerta() {
  const e = _cfgEdicion, d = e.datos, sede = operacionActual;
  const pestanas = _pestanasConFormularioDe(sede);
  const variables = _cfgVariablesParaAlerta(sede, d.pestana);
  const v = variables.find(x => x.col === d.col);
  const equiposPestana = [...new Set(variables.flatMap(x => x.equipos))];
  const condiciones = v && v.tipoCampo === 'lista' ? ['igual'] : ['mayor', 'menor', 'fuera'];
  return html`
    <div class="card"><div class="card-head">${e.nuevo ? 'Nueva alerta por correo' : 'Cambiar la alerta'}</div>
      <div class="card-body relleno-18">
        <div class="rejilla-campos">
          <div class="field"><label for="cfgAleNombre">Nombre de la alerta *</label><input id="cfgAleNombre" maxlength="60" value="${d.nombre}" placeholder="Temperatura alta de la torre" data-onchange="_cfgEditarValor('nombre', this.value)"></div>
          <div class="field"><label for="cfgAlePestana">Lecturas de *</label><select id="cfgAlePestana" data-onchange="_cfgAlertaPestana(this.value)">
            ${pestanas.map(p => html`<option value="${p.key}"${p.key === d.pestana ? html.crudo(' selected') : ''}>${p.label}</option>`)}</select></div>
          <div class="field"><label for="cfgAleVariable">Variable *</label><select id="cfgAleVariable" data-onchange="_cfgAlertaVariable(this.value)">
            <option value="">Elegir…</option>${variables.map(x => html`<option value="${x.col}"${x.col === d.col ? html.crudo(' selected') : ''}>${x.label}${x.unidad ? ` [${x.unidad}]` : ''} (${x.formato})</option>`)}</select></div>
        </div>
        ${v ? html`
          <div class="rejilla-campos">
            <div class="field"><label for="cfgAleCondicion">Avisar cuando *</label><select id="cfgAleCondicion" data-onchange="_cfgAlertaCondicion(this.value)">
              ${condiciones.map(c => html`<option value="${c}"${c === d.condicion ? html.crudo(' selected') : ''}>${CFG_CONDICIONES[c]}</option>`)}</select></div>
            ${d.condicion === 'mayor' || d.condicion === 'menor' ? html`<div class="field"><label for="cfgAleValor">Valor *${v.unidad ? ` (${v.unidad})` : ''}</label><input id="cfgAleValor" inputmode="decimal" value="${d.valor ?? ''}" data-onchange="_cfgAlertaNumero('valor', this.value)"></div>` : ''}
            ${d.condicion === 'fuera' ? html`<div class="field"><label for="cfgAleMin">Normal desde${v.unidad ? ` (${v.unidad})` : ''}</label><input id="cfgAleMin" inputmode="decimal" value="${d.min ?? ''}" data-onchange="_cfgAlertaNumero('min', this.value)"></div>
              <div class="field"><label for="cfgAleMax">hasta</label><input id="cfgAleMax" inputmode="decimal" value="${d.max ?? ''}" data-onchange="_cfgAlertaNumero('max', this.value)"></div>` : ''}
          </div>
          ${d.condicion === 'igual' ? html`<fieldset class="cfg-grupo-equipos"><legend>Cuando quede en *</legend>
            ${v.opciones.map(o => html`<label class="cfg-equipo"><input type="checkbox" value="${o}"${d.opciones.includes(o) ? html.crudo(' checked') : ''} data-onchange="_cfgAlertaOpcion(this.value, this.checked)"> ${o}</label>`)}</fieldset>` : ''}
          <h3 class="cfg-h3">Equipos (opcional)</h3>
          <p class="cap-sub cfg-p">Si no eliges ninguno, avisa de todos los de la pestaña.</p>
          <div class="cfg-equipos">${equiposPestana.map(eq => html`<label class="cfg-equipo"><input type="checkbox" value="${eq}"${d.equipos.includes(eq) ? html.crudo(' checked') : ''} data-onchange="_cfgMarcarEquipo(this.value, this.checked)"> ${eq}</label>`)}</div>
          <div class="rejilla-campos" style="margin-top:12px">
            <div class="field"><label for="cfgAleCorreos">Correos que reciben el aviso * (separados por coma)</label><input id="cfgAleCorreos" maxlength="1300" value="${d.correos.join(', ')}" placeholder="jefe@empresa.com, turno@empresa.com" data-onchange="_cfgAlertaCorreos(this.value)"></div>
            <div class="field"><label for="cfgAleHoras">No repetir el aviso del mismo equipo antes de (horas)</label><input id="cfgAleHoras" inputmode="numeric" value="${d.horas}" data-onchange="_cfgEditarValor('horas', this.value)"></div>
            <div class="field"><label for="cfgAlePrioridad">Prioridad de la orden que propone</label><select id="cfgAlePrioridad" data-onchange="_cfgEditarValor('prioridad', this.value)">
              ${CFG_PRIORIDADES.map(p => html`<option value="${p}"${p === d.prioridad ? html.crudo(' selected') : ''}>${p}</option>`)}</select></div>
          </div>` : ''}
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _cfgAlertaPestana(clave) {
  const p = _pestanasFormatosDe(operacionActual).find(x => x.key === clave);
  if (!p) return;
  Object.assign(_cfgEdicion.datos, { pestana: p.key, hoja: p.hoja, col: '', label: '', unidad: '', equipos: [], opciones: [] });
  _cfgRepintarEditor();
}

function _cfgAlertaVariable(col) {
  const d = _cfgEdicion.datos;
  const v = _cfgVariablesParaAlerta(operacionActual, d.pestana).find(x => x.col === col);
  Object.assign(d, { col, label: v ? v.label : '', unidad: v ? v.unidad : '', tipoCampo: v ? v.tipoCampo : 'numero', opciones: [], valor: '', min: '', max: '' });
  if (v && v.tipoCampo === 'lista') d.condicion = 'igual';
  else if (v && v.rango) Object.assign(d, { condicion: 'fuera', min: v.rango.min ?? '', max: v.rango.max ?? '' }); // su rango normal, ya puesto
  else d.condicion = 'mayor';
  _cfgRepintarEditor();
}

function _cfgAlertaCondicion(c) {
  _cfgEdicion.datos.condicion = c;
  _cfgRepintarEditor();
}

function _cfgAlertaNumero(clave, valor) {
  _cfgEdicion.datos[clave] = String(valor).trim().replace(',', '.');
}

function _cfgAlertaCorreos(texto) {
  _cfgEdicion.datos.correos = String(texto).split(/[,;\s]+/).filter(Boolean);
}

function _cfgAlertaOpcion(opcion, marcada) {
  const d = _cfgEdicion.datos;
  d.opciones = d.opciones.filter(x => x !== opcion);
  if (marcada) d.opciones.push(opcion);
}

function _cfgPrepararAlerta(sede, e) {
  const d = e.datos;
  if (!_cfgTexto(d.nombre, 60)) return { error: 'Escribe el nombre de la alerta.' };
  if (!d.col) return { error: 'Elige la variable.' };
  if (d.condicion === 'igual' && !d.opciones.length) return { error: 'Marca en qué valores avisa.' };
  if ((d.condicion === 'mayor' || d.condicion === 'menor') && (d.valor === '' || !isFinite(Number(d.valor)))) return { error: 'Escribe el valor (un número; usa punto para decimales).' };
  if (d.condicion === 'fuera') {
    const mal = _cfgErrorRango(d);
    if (mal) return { error: 'En el rango, ' + mal };
    if ((d.min === '' || d.min == null) && (d.max === '' || d.max == null)) return { error: 'Escribe al menos uno de los límites del rango.' };
  }
  const correos = (Array.isArray(d.correos) ? d.correos : []).map(c => String(c).trim()).filter(Boolean);
  const malos = correos.filter(c => !CFG_RE_CORREO.test(c));
  if (malos.length) return { error: 'Revisa estos correos: ' + malos.join(', ') + '.' };
  if (!correos.length) return { error: 'Escribe al menos un correo.' };
  if (correos.length > 10) return { error: 'Como mucho 10 correos por alerta.' };
  const datos = _cfgValidarAlerta({ ...d, correos });
  return datos ? { datos } : { error: 'Revisa la alerta: falta algún dato.' };
}

/* ── Por aprobar / Mis propuestas ── */

/** Lo que cambia una propuesta respecto a lo publicado, en frases cortas. */
function _cfgCambios(tipo, antes, despues, accion) {
  if (accion === 'archivar') return [tipo === 'formato' && despues.base ? 'Volver al formato original del sistema.' : 'Archivarlo (deja de salir; los datos no se borran).'];
  if (accion === 'activar' && antes && JSON.stringify(antes) === JSON.stringify(despues)) return ['Volver a activarlo.'];
  const cambios = AUTO_TIPOS.includes(tipo) ? _autoCambios(tipo, antes, despues)
    : ACT_TIPOS.includes(tipo) ? _actCambios(tipo, antes, despues)
    : INF_TIPOS.includes(tipo) ? _infCambios(tipo, antes, despues)
    : GOV_TIPOS.includes(tipo) ? _govCambios(tipo, antes, despues)
    : tipo === 'lista' ? _cfgCambiosLista(antes || { valores: [], archivados: [] }, despues)
    : !antes ? _cfgCambiosNuevo(tipo, despues)
    : tipo === 'pestana' ? _cfgCambiosPestana(antes, despues)
    : tipo === 'plantilla' ? _cfgCambiosPlantilla(antes, despues)
    : tipo === 'alerta' ? _cfgCambiosAlerta(antes, despues)
    : tipo === 'variable' ? _cfgCambiosCampo(antes, despues)
    : _cfgCambiosFormato(antes, despues);
  return cambios.length ? cambios : ['Sin cambios en lo que se ve.'];
}

function _cfgCambiosNuevo(tipo, d) {
  if (tipo === 'pestana') return [`Pestaña nueva "${d.label}" (${d.titulo}).`];
  if (tipo === 'plantilla') return [`Plantilla nueva "${d.nombre}" con ${d.tareas.length} tarea${d.tareas.length === 1 ? '' : 's'}${d.equipos.length ? ' para ' + d.equipos.join(', ') : ''}.`];
  if (tipo === 'variable') return [`Variable nueva en la biblioteca: ${_cfgNombreCampo(d)} (${CFG_TIPOS_CAMPO[d.tipo]}${_cfgTextoRango(d.min, d.max) ? ', normal ' + _cfgTextoRango(d.min, d.max) : ''}).`];
  if (tipo === 'alerta') return [`Alerta nueva: ${d.label} — ${_cfgTextoCondicion(d)}${d.equipos.length ? ' en ' + d.equipos.join(', ') : ''}. Correo a: ${d.correos.join(', ')}.`];
  return [`Formato nuevo con ${d.campos.filter(c => !c.archivado).length} variables para ${d.equipos.join(', ')}.`];
}

function _cfgCambiosLista(a, d) {
  const cambios = [];
  const nuevos = d.valores.filter(v => !a.valores.includes(v) && !a.archivados.includes(v));
  const vuelven = d.valores.filter(v => a.archivados.includes(v));
  const salen = a.valores.filter(v => !d.valores.includes(v));
  if (nuevos.length) cambios.push('Se agregan: ' + nuevos.join(', ') + '.');
  if (vuelven.length) cambios.push('Vuelven: ' + vuelven.join(', ') + '.');
  if (salen.length) cambios.push('Se archivan: ' + salen.join(', ') + '.');
  return cambios;
}

function _cfgCambiosPestana(a, d) {
  const cambios = [];
  if (a.label !== d.label) cambios.push(`Nombre: "${a.label}" → "${d.label}".`);
  if (a.titulo !== d.titulo) cambios.push(`Título: "${a.titulo}" → "${d.titulo}".`);
  return cambios;
}

/** Equipos que entran y que salen. */
function _cfgCambiosEquipos(a, d) {
  const cambios = [];
  const mas = d.equipos.filter(x => !a.equipos.includes(x)), menos = a.equipos.filter(x => !d.equipos.includes(x));
  if (mas.length) cambios.push('Equipos que entran: ' + mas.join(', ') + '.');
  if (menos.length) cambios.push('Equipos que salen: ' + menos.join(', ') + '.');
  return cambios;
}

function _cfgCambiosPlantilla(a, d) {
  const cambios = [];
  if (a.nombre !== d.nombre) cambios.push(`Nombre: "${a.nombre}" → "${d.nombre}".`);
  if (a.descripcion !== d.descripcion) cambios.push(`Descripción de la orden: "${d.descripcion || '—'}".`);
  if (a.tipo !== d.tipo) cambios.push(`Tipo: ${d.tipo || '—'}.`);
  if (a.prioridad !== d.prioridad) cambios.push(`Prioridad: ${d.prioridad}.`);
  cambios.push(..._cfgCambiosEquipos(a, d));
  const mas = d.tareas.filter(x => !a.tareas.includes(x)), menos = a.tareas.filter(x => !d.tareas.includes(x));
  mas.forEach(t => cambios.push(`Tarea nueva: ${t}`));
  menos.forEach(t => cambios.push(`Sale la tarea: ${t}`));
  if (!mas.length && !menos.length && a.tareas.join('|') !== d.tareas.join('|')) cambios.push('Cambia el orden de las tareas.');
  if (a.observaciones !== d.observaciones) cambios.push('Cambian las observaciones.');
  return cambios;
}

function _cfgCambiosAlerta(a, d) {
  const cambios = [];
  if (a.nombre !== d.nombre) cambios.push(`Nombre: "${a.nombre}" → "${d.nombre}".`);
  if (a.col !== d.col || _cfgTextoCondicion(a) !== _cfgTextoCondicion(d)) cambios.push(`Condición: ${d.label} — ${_cfgTextoCondicion(d)}.`);
  cambios.push(..._cfgCambiosEquipos(a, d));
  const mas = d.correos.filter(x => !a.correos.includes(x)), menos = a.correos.filter(x => !d.correos.includes(x));
  if (mas.length) cambios.push('Correos que entran: ' + mas.join(', ') + '.');
  if (menos.length) cambios.push('Correos que salen: ' + menos.join(', ') + '.');
  if (a.horas !== d.horas) cambios.push(`No repetir antes de ${d.horas} horas.`);
  if (a.prioridad !== d.prioridad) cambios.push(`Prioridad de la orden: ${d.prioridad}.`);
  return cambios;
}

function _cfgNombreCampo(c) { return c.label + (c.unidad ? ` [${c.unidad}]` : ''); }

/** Lo que cambia de una variable que ya estaba. */
function _cfgCambiosCampo(a, c) {
  if (!a.archivado && c.archivado) return [`Se archiva: ${_cfgNombreCampo(a)}.`];
  const cambios = a.archivado && !c.archivado ? [`Vuelve: ${_cfgNombreCampo(c)}.`] : [];
  const dif = [];
  if (_cfgNombreCampo(a) !== _cfgNombreCampo(c)) dif.push(`"${_cfgNombreCampo(a)}" → "${_cfgNombreCampo(c)}"`);
  if (a.tipo !== c.tipo) dif.push(`tipo ${CFG_TIPOS_CAMPO[a.tipo]} → ${CFG_TIPOS_CAMPO[c.tipo]}`);
  if (a.opciones.join('|') !== c.opciones.join('|')) dif.push(`opciones: ${c.opciones.join(', ') || '—'}`);
  if (a.requerido !== c.requerido) dif.push(c.requerido ? 'pasa a obligatoria' : 'deja de ser obligatoria');
  if (a.grupo !== c.grupo) dif.push(`grupo "${c.grupo}"`);
  if (a.horometro !== c.horometro) dif.push(c.horometro ? 'pasa a ser el horómetro' : 'deja de ser el horómetro');
  if (a.grafica !== c.grafica) dif.push(c.grafica ? 'se grafica' : 'no se grafica');
  if (_cfgTextoRango(a.min, a.max) !== _cfgTextoRango(c.min, c.max)) dif.push(_cfgTextoRango(c.min, c.max) ? `normal ${_cfgTextoRango(c.min, c.max)}` : 'sin rango normal');
  dif.push(..._cfgCambiosAvanzados(a, c));
  if (dif.length) cambios.push(`${_cfgNombreCampo(a)}: ${dif.join('; ')}.`);
  return cambios;
}

/** Lo que cambia en las opciones avanzadas de una variable. */
function _cfgCambiosAvanzados(a, c) {
  const dif = [];
  const par = (x, y) => (x == null && y == null ? '' : x != null && y != null ? `${x} a ${y}` : x != null ? `desde ${x}` : `hasta ${y}`);
  if (par(a.minDuro, a.maxDuro) !== par(c.minDuro, c.maxDuro)) dif.push(par(c.minDuro, c.maxDuro) ? `límites ${par(c.minDuro, c.maxDuro)}` : 'sin límites');
  if ((a.decimales ?? null) !== (c.decimales ?? null)) dif.push(c.decimales == null ? 'decimales libres' : c.decimales === 0 ? 'entero' : `${c.decimales} decimales`);
  if (!!a.noBaja !== !!c.noBaja) dif.push(c.noBaja ? 'no puede bajar' : 'puede bajar');
  if ((a.saltoMax ?? null) !== (c.saltoMax ?? null)) dif.push(c.saltoMax ? `pregunta si cambia más de ${c.saltoMax} %` : 'sin pregunta por cambio');
  if ((a.ayuda || '') !== (c.ayuda || '')) dif.push(c.ayuda ? `ayuda: "${c.ayuda}"` : 'sin ayuda');
  const si = x => (x.mostrarSi ? x.mostrarSi.col + ':' + x.mostrarSi.valores.join('|') : '');
  if (si(a) !== si(c)) dif.push(c.mostrarSi ? `se muestra solo si ${c.mostrarSi.col} queda en ${c.mostrarSi.valores.join(' o ')}` : 'se muestra siempre');
  const fo = x => (x.formula ? x.formula.op + ':' + x.formula.a + ':' + x.formula.b : '');
  if (fo(a) !== fo(c) && c.formula) dif.push(`cálculo: ${CFG_OPERACIONES[c.formula.op]} con A = ${c.formula.a} y B = ${c.formula.b}`);
  return dif;
}

function _cfgCambiosFormato(a, d) {
  const cambios = [];
  if (a.titulo !== d.titulo) cambios.push(`Nombre: "${a.titulo}" → "${d.titulo}".`);
  cambios.push(..._cfgCambiosEquipos(a, d));
  const porCol = new Map(a.campos.map(c => [c.col, c]));
  d.campos.forEach(c => {
    const previo = porCol.get(c.col);
    if (!previo) {
      if (c.archivado) return;
      const extra = [c.requerido ? 'obligatoria' : '', c.formula ? CFG_OPERACIONES[c.formula.op] : '', c.mostrarSi ? 'con condición' : ''].filter(Boolean);
      cambios.push(`Variable nueva: ${_cfgNombreCampo(c)} (${CFG_TIPOS_CAMPO[c.tipo]}${extra.length ? ', ' + extra.join(', ') : ''}).`);
      return;
    }
    cambios.push(..._cfgCambiosCampo(previo, c));
  });
  const comunes = d.campos.filter(c => !c.archivado && porCol.has(c.col) && !porCol.get(c.col).archivado).map(c => c.col);
  const ordenAntes = a.campos.filter(c => comunes.includes(c.col)).map(c => c.col);
  if (comunes.join('|') !== ordenAntes.join('|')) cambios.push('Cambia el orden de las variables.');
  return cambios;
}

/** Lo que había publicado antes de una propuesta (para comparar). */
function _cfgDatosAntes(sede, prop) {
  const item = _cfgItem(sede, prop.Id);
  if (item) return _cfgUltimosDatos(item);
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
    const impacto = p.EstadoPropuesta === 'Pendiente'
      ? _cfgImpacto(sede, { Id: p.Id, Tipo: p.Tipo, Datos: p.Datos, Estado: p.Accion === 'archivar' ? 'Archivado' : 'Activo' }, _cfgDatosAntes(sede, p)) : [];
    return html`
      <div class="card mb-16 cfg-propuesta">
        <div class="card-body relleno-14">
          <div class="cfg-prop-cabeza">
            <span><b>${p.Codigo}</b> · ${CFG_ACCIONES[p.Accion]} ${CFG_TIPOS[p.Tipo].toLowerCase()} <b>${p.Nombre}</b></span>
            <span class="cfg-chip ${p.EstadoPropuesta === 'Pendiente' ? 'cfg-chip-pendiente' : p.EstadoPropuesta === 'Aprobada' ? 'cfg-chip-app' : 'cfg-chip-archivado'}">${p.EstadoPropuesta}</span>
          </div>
          <div class="cap-sub">Propuesta por ${p.Por} el ${fmtFecha(p.Fecha)}${p.Motivo ? html` · "${p.Motivo}"` : ''}</div>
          ${p.EstadoPropuesta === 'Pendiente' && p.Aprobaciones.length ? html`<div class="cap-sub">Aprobada por ${p.Aprobaciones.map(a => a.por).join(', ')} · falta${_govAprobacionesNecesarias(sede) - p.Aprobaciones.length === 1 ? '' : 'n'} ${Math.max(1, _govAprobacionesNecesarias(sede) - p.Aprobaciones.length)}</div>` : ''}
          ${p.EstadoPropuesta !== 'Pendiente' && (p.RevisadoPor || p.Nota) ? html`<div class="cap-sub">${p.EstadoPropuesta} por ${p.RevisadoPor || '—'}${p.FechaRevision ? ' el ' + fmtFecha(p.FechaRevision) : ''}${p.Nota ? html` · "${p.Nota}"` : ''}</div>` : ''}
          <ul class="cfg-cambios">${cambios.map(c => html`<li>${c}</li>`)}</ul>
          ${desfasada ? html`<div class="cfg-aviso">Se hizo sobre otra versión: mientras tanto se publicó un cambio. Al aprobarla, revisa que no deshaga ese cambio.</div>` : ''}
          ${impacto.length ? html`<div class="cfg-impacto"><b>Lo que toca:</b><ul>${impacto.map(t => html`<li>${t}</li>`)}</ul></div>` : ''}
          ${abierta && p.Tipo === 'formato' ? html`<div class="cfg-comparar">
            <div><div class="cfg-comparar-titulo">Antes</div><div class="cfg-vista-previa" id="cfgVistaAntes"></div></div>
            <div><div class="cfg-comparar-titulo">Con el cambio</div><div class="cfg-vista-previa" id="cfgVistaPropuesta"></div></div>
          </div>` : ''}
          ${p.EstadoPropuesta === 'Pendiente' ? html`<div class="cfg-acciones">
            ${p.Tipo === 'formato' ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgVerPropuesta(${html.arg(p.Codigo)})">${abierta ? 'Ocultar la comparación' : 'Comparar antes y después'}</button>` : ''}
            ${esAdmin() ? html`<button type="button" class="btn btn-primary btn-sm" data-onclick="cfgAprobarPropuesta(${html.arg(p.Codigo)})">Aprobar y publicar</button>
              <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgAprobarProgramado(${html.arg(p.Codigo)})">Aprobar y programar…</button>
              <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgRechazarPropuesta(${html.arg(p.Codigo)})">Rechazar</button>` : ''}
            ${p.Por === yo ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgRetirarPropuesta(${html.arg(p.Codigo)})">Retirar</button>` : ''}
          </div>` : ''}
        </div>
      </div>`;
  };
  cont.innerHTML = String(html`
    ${_cfgHtmlBorradores(sede)}
    <h3 class="cfg-h3">${esAdmin() ? 'Esperan tu aprobación' : 'Pendientes'} (${pendientes.length})</h3>
    ${pendientes.length ? pendientes.map(fila) : html`<div class="cap-sub mb-16">${esAdmin() ? 'No hay cambios por aprobar.' : 'No tienes propuestas pendientes.'}</div>`}
    ${revisadas.length ? html`<h3 class="cfg-h3">Revisadas</h3>${revisadas.map(fila)}` : ''}`);
  if (_cfgRevisando) {
    const p = lista.find(x => x.Codigo === _cfgRevisando);
    if (p && p.Tipo === 'formato') {
      _cfgPintarSoloVer(document.getElementById('cfgVistaPropuesta'), p.Datos, 'cfgpp');
      _cfgPintarSoloVer(document.getElementById('cfgVistaAntes'), _cfgDatosAntes(sede, p), 'cfgpa');
    }
  }
}

/** Un formato en pantalla, para mirarlo (sin escribir en él). */
function _cfgPintarSoloVer(cont, datos, prefijo) {
  if (!cont) return;
  if (!datos) { cont.innerHTML = '<div class="cap-sub">No existía: es nuevo.</div>'; return; }
  const campos = datos.campos.filter(c => !c.archivado).map(_cfgCampoMotor).map((c, k) => ({ ...c, id: prefijo + k }));
  cont.innerHTML = `<div class="cfg-vp-titulo">${esc(datos.titulo)} · ${datos.equipos.length} equipo${datos.equipos.length === 1 ? '' : 's'}</div>`
    + _htmlCamposReporteCompresor(null, campos, prefijo);
  cont.querySelectorAll('input, select, textarea').forEach(el => { el.disabled = true; });
}

function cfgVerPropuesta(codigo) {
  _cfgRevisando = _cfgRevisando === codigo ? null : codigo;
  renderCfgPropuestas();
}

async function cfgAprobarPropuesta(codigo) {
  if (!esAdmin()) return;
  const p = _cfgDe(operacionActual).propuestas.find(x => x.Codigo === codigo);
  if (!p || p.EstadoPropuesta !== 'Pendiente') return;
  const desfasada = (_cfgItem(operacionActual, p.Id)?.Version || 0) !== p.VersionBase;
  if (!(await confirmarAccion({ titulo: `¿Aprobar y publicar ${codigo}?`,
    texto: (desfasada ? 'Se hizo sobre otra versión: lo que se publicó después se reemplaza con esta propuesta. ' : '') + 'Se aplica de inmediato en Reportes.',
    aceptar: 'Aprobar y publicar' }))) return;
  await _cfgAprobar(p, '');
}

/** Aprobar ahora, pero que entre en vigor más tarde (por ejemplo, al cambio de turno). */
async function cfgAprobarProgramado(codigo) {
  if (!esAdmin()) return;
  const p = _cfgDe(operacionActual).propuestas.find(x => x.Codigo === codigo);
  if (!p || p.EstadoPropuesta !== 'Pendiente') return;
  const local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const datos = await pedirDatos({ titulo: `¿Cuándo entra en vigor ${codigo}?`, texto: 'Queda aprobada ya; hasta esa hora rige lo de ahora.', aceptar: 'Aprobar y programar',
    campos: [{ nombre: 'desde', etiqueta: 'Fecha y hora', tipo: 'fechahora', requerido: true, min: local(Date.now() + 5 * 60000), valor: local(Date.now() + 60 * 60000) }],
    validar: d => (Date.parse(d.desde) > Date.now() ? '' : 'La fecha tiene que ser más adelante.') });
  if (!datos) return;
  await _cfgAprobar(p, new Date(Date.parse(datos.desde)).toISOString());
}

async function _cfgAprobar(p, desde) {
  const sede = operacionActual;
  // Cuatro ojos: quien propuso no aprueba, y pueden hacer falta dos.
  if (_govCuatroOjos(sede)) {
    const yo = _cfgUsuario();
    if (p.Por === yo) { aviso('No puedes aprobar tu propio cambio: lo aprueba otro administrador.', 'advertencia'); return; }
    const previas = p.Aprobaciones.filter(a => a.por !== p.Por);
    if (previas.some(a => a.por === yo)) { aviso('Ya la aprobaste: falta la aprobación de otro administrador.', 'advertencia'); return; }
    if (previas.length + 1 < _govAprobacionesNecesarias(sede)) {
      try {
        await _cfgMarcarPropuesta(sede, p.Codigo, { Aprobaciones: JSON.stringify(previas.concat([{ por: yo, fecha: new Date().toISOString() }])) });
        renderConfiguracion();
        aviso(`Aprobación ${previas.length + 1} de ${_govAprobacionesNecesarias(sede)} para ${p.Codigo}: falta la de otro administrador.`, 'exito');
      } catch (err) { aviso('No se pudo aprobar: ' + err.message, 'error'); }
      return;
    }
    p = { ...p, aprobadores: previas.map(a => a.por).concat([yo]).join(' y ') };
  }
  try {
    const estado = p.Accion === 'archivar' ? 'Archivado' : 'Activo';
    await _cfgPublicar(sede, { Id: p.Id, Tipo: p.Tipo, Datos: p.Datos, Estado: estado },
      { accion: p.Accion, versionBase: _cfgItem(sede, p.Id)?.Version || 0, por: p.Por, aprobadoPor: p.aprobadores || _cfgUsuario(), motivo: p.Motivo, desde });
    await _cfgMarcarPropuesta(sede, p.Codigo, { Estado: 'Aprobada', RevisadoPor: p.aprobadores || _cfgUsuario(), FechaRevision: new Date().toISOString(),
      Nota: desde ? 'Programada para el ' + _cfgFechaHora(desde) : '' });
    renderConfiguracion();
    aviso(desde ? `${p.Codigo} quedó aprobada y entra en vigor el ${_cfgFechaHora(desde)}` : `${p.Codigo} quedó publicada.`, 'exito');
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
  const cuatroOjos = _govCuatroOjos(sede) && f.Tipo !== 'permisos';
  if (!(await confirmarAccion({ titulo: `¿Volver a la versión ${f.Version} de "${f.Nombre}"?`,
    texto: cuatroOjos ? 'Queda como propuesta: otro administrador la aprueba (cuatro ojos).' : 'Se publica como una versión nueva, igual a esa. Se aplica de inmediato.', aceptar: 'Volver a esa versión' }))) return;
  try {
    const actual = _cfgItem(sede, id);
    const r = await _cfgGuardarCambio(sede, { Id: id, Tipo: f.Tipo, Datos: f.Datos, Estado: f.Estado }, {
      accion: 'editar', versionBase: actual ? actual.Version : 0, motivo: `Vuelve a la versión ${f.Version}` });
    delete _cfgHistorialCache[sede];
    renderCfgHistorial();
    aviso(r.publicado ? 'Listo: quedó como la versión ' + f.Version + '.' : `Quedó como propuesta ${r.codigo}: otro administrador la aprueba.`, 'exito');
  } catch (err) {
    aviso('No se pudo: ' + err.message, 'error');
  }
}
