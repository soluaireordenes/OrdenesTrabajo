// Hoja de vida de equipos (HVD).
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════════════════════
   HVD — HOJA DE VIDA DE EQUIPOS
   Ficha técnica por equipo (foto + especificaciones) + el historial
   de órdenes de trabajo de ese equipo, que se agrega SOLO cada vez
   que se cierra una orden — no hay que hacer nada aparte.
══════════════════════════════════════════════════════════════ */
const HVD_EQUIPOS_COLS = ['Equipo','Descripcion','Marca','Modelo','Serie','Fabricante','Voltaje','Potencia','RPM','RangosTrabajo','FechaPuestaMarcha','DatosInteres','FotoDriveFileId'];

// Repuestos de cada equipo: un CATÁLOGO por equipo (no es movimiento de stock,
// solo la lista de los repuestos que lleva ese equipo). Una fila por repuesto;
// al guardar se reemplazan todas las filas de ese equipo.
// NumeroParte, Critico, Bodega y Proveedor llegaron con el empalme de entrega
// de Zipaquirá 2: con ellos se arma la lista de lo que hay que comprar.
const HVD_REPUESTOS_COLS = ['Equipo','#','Codigo','Nombre','Cantidad','Ubicacion','Observacion','NumeroParte','Critico','Bodega','Proveedor'];
const REPUESTO_BODEGA_OPCIONES = ['En bodega', 'Comprar'];

// Campos de especificaciones de la Hoja de Vida (los que se muestran/guardan
// además de la foto y el historial).
const HVD_CAMPOS_SPECS = [
  { id: 'hvd_ubicacion',   col: 'Ubicacion',         label: 'Ubicación' }, // solo en los que la piden (botiquines y camillas)
  { id: 'hvd_descripcion', col: 'Descripcion',       label: 'Descripción' },
  { id: 'hvd_marca',       col: 'Marca',             label: 'Marca' },
  { id: 'hvd_modelo',      col: 'Modelo',            label: 'Modelo' },
  { id: 'hvd_serie',       col: 'Serie',             label: 'Serie' },
  { id: 'hvd_fabricante',  col: 'Fabricante',        label: 'Fabricante' },
  { id: 'hvd_voltaje',     col: 'Voltaje',           label: 'Voltaje [V]' },
  { id: 'hvd_potencia',    col: 'Potencia',          label: 'Potencia [HP]' },
  { id: 'hvd_rpm',         col: 'RPM',               label: 'RPM' },
  { id: 'hvd_rangos',      col: 'RangosTrabajo',     label: 'Rangos de trabajo' },
  { id: 'hvd_fecha',       col: 'FechaPuestaMarcha', label: 'Fecha puesta en marcha', type: 'date' },
  { id: 'hvd_datos',       col: 'DatosInteres',      label: 'Datos de interés', full: true },
];

// En las infraestructuras la hoja de vida solo tiene sentido con Descripción,
// Modelo y Datos de interés (no tienen marca, serie, voltaje, RPM, etc.). Se
// detectan por el nombre.
function _esEquipoInfraestructura(nombre) {
  return /INFRAESTRUCTURA/i.test(String(nombre || ''));
}
// Campos que NO aplican a ciertos equipos y se ocultan de su hoja de vida:
//  • Drycoolers y SCPISTON: sin Potencia ni RPM.
//  • Arrancadores y SCEMERGENCIA: sin RPM.
function _colsOcultasHVD(nombre) {
  const n = String(nombre || '').toUpperCase();
  const ocultas = new Set();
  // Todos los secadores (SC… en Zipaquirá, "Secador …" en Zipaquirá 2) y
  // los arrancadores no llevan RPM.
  if (/^SC/.test(n) || /^SECADOR/.test(n) || /^ARRANCADOR/.test(n)) ocultas.add('RPM');
  // Drycoolers, SCPISTON, SCAIRESELLOS y las UPS tampoco llevan Potencia.
  if (/DRYCOOLER/.test(n) || n === 'SCPISTON' || n === 'SCAIRESELLOS' || /^UPS/.test(n)) { ocultas.add('Potencia'); ocultas.add('RPM'); }
  return ocultas;
}

function _camposSpecsParaEquipo(nombre) {
  const fijo = _otroEquipoFijo(nombre);
  if (fijo && fijo.campos) return HVD_CAMPOS_SPECS.filter(c => fijo.campos.includes(c.col));
  if (_esEquipoInfraestructura(nombre)) {
    return HVD_CAMPOS_SPECS.filter(c => ['Descripcion', 'Modelo', 'DatosInteres'].includes(c.col));
  }
  const ocultas = _colsOcultasHVD(nombre);
  return HVD_CAMPOS_SPECS.filter(c => c.col !== 'Ubicacion' && !ocultas.has(c.col));
}

let hvdEquipoActual = null;
// 'operacion' → lista de EQUIPOS_POR_SEDE, historial = órdenes cerradas (como
// siempre). 'seguridad' → lista de Inventario de Equipos con Tipo=seguridad,
// historial = las observaciones anuales de ese equipo (no hay OT de por medio).
let hvdModoActual = 'operacion';

/** Junta todos los nombres de equipo de la sede activa en una sola lista
 *  plana (sin importar en qué grupo estén), para mostrarlos en el panel
 *  izquierdo de HVD — equipos de OPERACIÓN. */
function _listaEquiposPlanaSede() {
  const grupos = EQUIPOS_POR_SEDE[operacionActual] || EQUIPOS_LISTADO_GENERAL;
  const nombres = [];
  Object.values(grupos).forEach(items => {
    items.forEach(item => nombres.push(Array.isArray(item) ? item[0] : item));
  });
  return nombres;
}

/** Equipos de SEGURIDAD: vienen del Inventario de Equipos (Codificacion +
 *  Tipo=seguridad), no de EQUIPOS_POR_SEDE — se identifican por su
 *  Codificación (puede haber varios "Extintor" con codificaciones distintas). */
async function _listaEquiposSeguridad() {
  await asegurarHoja(SH.inventarioEquiposBase, INVENTARIO_EQUIPOS_BASE_COLS);
  const base = await leerHojaGenericaCacheada(SH.inventarioEquiposBase);
  return base.filter(b => b.Tipo === 'seguridad');
}

function hvdCambiarModo(modo) {
  if (modo === hvdModoActual) return;
  hvdModoActual = modo;
  hvdEquipoActual = null;
  const listaEl = document.getElementById('hvdListaEquipos');
  if (listaEl) listaEl.innerHTML = '<div class="texto-cargando">Cargando…</div>';
  document.getElementById('hvdTitulo').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line></svg> Selecciona un equipo';
  document.getElementById('hvdContenido').innerHTML = '<div class="vacio-centrado holgado">Elige un equipo de la lista para ver su hoja de vida.</div>';
  hvdRenderListaEquipos();
}

async function hvdRenderListaEquipos() {
  const cont = document.getElementById('hvdListaEquipos');
  const tabOp  = document.getElementById('hvdTabOperacion');
  const tabSeg = document.getElementById('hvdTabSeguridad');
  if (tabOp && tabSeg) {
    const activoStyle = 'background:var(--brand-light);color:var(--brand);font-weight:700;border-bottom:2px solid var(--accent)';
    tabOp.style.cssText  = hvdModoActual === 'operacion' ? activoStyle : '';
    tabSeg.style.cssText = hvdModoActual === 'seguridad' ? activoStyle : '';
  }

  if (hvdModoActual === 'operacion') {
    // Con sus grupos, como en órdenes y en el empalme: con 45 equipos
    // seguidos no se sabía dónde empezaba cada tipo.
    const grupos = Object.entries(EQUIPOS_POR_SEDE[operacionActual] || EQUIPOS_LISTADO_GENERAL)
      .map(([grupo, items]) => [grupo, items.map(i => (Array.isArray(i) ? i[0] : i))]).filter(([, equipos]) => equipos.length);
    if (!grupos.length) { cont.innerHTML = '<div class="texto-cargando">Esta sede aún no tiene una lista de equipos configurada.</div>'; return; }
    cont.innerHTML = grupos.map(([grupo, equipos]) => `<div class="hvd-grupo">${esc(grupo)}</div>`
      + equipos.map(eq => _htmlItemListaHVD(eq, esc(_equipoSinEmpresa(eq)))).join('')).join('');
    return;
  }

  // Otros equipos: los fijos de la sede (OTROS_EQUIPOS_POR_SEDE) y los que
  // se registraron en Inventario de Equipos con ese tipo (hay que traerlos
  // de Sheets).
  let listaFijos = OTROS_EQUIPOS_POR_SEDE[operacionActual] || [];
  // Los extintores muestran si la recarga está vencida o por vencer.
  let ultimaRecarga = {}, datosExtintores = {};
  if (listaFijos.some(eq => eq.extintor)) {
    let recargas = [];
    try { recargas = await _leerRecargasExtintores(); } catch (e) { _reportarError('recargas de extintores', e); }
    ultimaRecarga = _ultimaRecargaPorEquipo(recargas);
    try { datosExtintores = await _leerDatosExtintores(); } catch (e) { _reportarError('datos de los extintores', e); }
    const conDatos = await _nombresConDatosHVD(recargas);
    listaFijos = listaFijos.filter(eq => !eq.anterior || conDatos.has(eq.nombre));
  }
  const etiquetaRecarga = eq => {
    if (!eq.extintor) return '';
    const est = _estadoExtintor(datosExtintores[eq.nombre]?.vence, ultimaRecarga[eq.nombre]);
    return est.estado === 'recarga' ? ' <span class="hvd-recarga pronto">En recarga</span>'
      : est.estado === 'vencida' ? ' <span class="hvd-recarga vencida">Recarga vencida</span>'
      : est.estado === 'pronto' ? ' <span class="hvd-recarga pronto">Recarga pronto</span>' : '';
  };
  // Antes del primer extintor, el botón para cargar los datos de todos.
  const primerExtintor = esAdmin() && listaFijos.find(eq => eq.extintor);
  const fijos = listaFijos.map(eq => (eq === primerExtintor
    ? '<button type="button" class="btn btn-ghost btn-sm hvd-cargar-extintores" data-onclick="cargarDatosExtintores()">Cargar ubicación y próxima recarga</button>' : '')
    + _htmlItemListaHVD(eq.nombre, esc(eq.nombre) + (eq.deBaja ? ' <span class="hvd-de-baja">De baja</span>' : eq.anterior ? ' <span class="hvd-de-baja">Nombre anterior</span>' : '') + etiquetaRecarga(eq))).join('');
  cont.innerHTML = fijos + '<div class="texto-cargando">Cargando…</div>';
  try {
    const equipos = await _listaEquiposSeguridad();
    const registrados = equipos.map(eq => _htmlItemListaHVD(eq.Codificacion, `${esc(eq.Codificacion)} — ${esc(eq.Equipo)}`)).join('');
    cont.innerHTML = (fijos || registrados)
      ? fijos + registrados
      : _estadoVacio({ icono: 'caja', titulo: 'Todavía no hay otros equipos', detalle: 'Se registran en Inventario de Equipos con el tipo "Otros equipos".', compacto: true });
  } catch (e) {
    cont.innerHTML = fijos + `<div class="error-carga-simple">${esc(e.message)}</div>`;
  }
}

/** Nombres con algo guardado: su ficha, una recarga o una orden. Con esto
 *  los nombres anteriores de los extintores siguen a la vista solo si
 *  tienen información. */
async function _nombresConDatosHVD(recargas) {
  let fichas = [];
  try {
    await asegurarHoja(SH.hvdEquipos, HVD_EQUIPOS_COLS);
    fichas = (await leerHojaGenericaCacheada(SH.hvdEquipos)).filter(f => HVD_EQUIPOS_COLS.some(c => c !== 'Equipo' && String(f[c] || '').trim()));
  } catch (e) { _reportarError('fichas de la hoja de vida', e); }
  return new Set([...fichas, ...recargas, ...allOrdenes].map(f => String(f.Equipo || '').trim()));
}

function _htmlItemListaHVD(clave, etiquetaHtml) {
  const activo = clave === hvdEquipoActual;
  return `<div data-onclick="hvdSeleccionarEquipo(${_jsArg(clave)})"
      style="padding:11px 16px;cursor:pointer;font-size:13px;border-bottom:1px solid var(--border);
             font-weight:${activo ? '700' : '400'};
             background:${activo ? 'var(--surface2)' : 'transparent'};
             color:${activo ? 'var(--brand)' : 'inherit'}"
      data-onmouseover="_fondo(this, 'var(--surface2)')"
      data-onmouseout="_fondo(this, '${activo ? 'var(--surface2)' : 'transparent'}')">
      ${etiquetaHtml}
    </div>`;
}

/** Lee, dentro de la hoja HVD, la fila con specs de un equipo puntual
 *  (o null si todavía no se ha guardado nada de ese equipo). */
async function _leerFilaHVD(equipo) {
  await asegurarHoja(SH.hvdEquipos, HVD_EQUIPOS_COLS);
  const filas = await leerHojaGenerica(SH.hvdEquipos);
  return filas.find(f => f.Equipo === equipo) || null;
}

async function hvdSeleccionarEquipo(equipo) {
  const otroEquipo = equipo !== hvdEquipoActual;
  hvdEquipoActual = equipo;
  hvdRenderListaEquipos();
  document.getElementById('hvdTitulo').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line></svg> ' + esc(equipo);
  const cont = document.getElementById('hvdContenido');
  cont.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text3);font-size:13px">Cargando hoja de vida…</div>';

  const extintor = hvdModoActual === 'seguridad' && _otroEquipoFijo(equipo);
  const lecturaExtintor = extintor && extintor.extintor && !extintor.anterior ? _datosDeExtintor(equipo) : null;
  let specs = null;
  try {
    specs = await _leerFilaHVD(equipo);
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--danger);font-size:13px;display:flex;align-items:center;gap:6px"><svg class="nav-icon sin-encoger" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
    return;
  }
  specs = specs || {};
  // Antioquia: lo que no se haya escrito en la Hoja de Vida sale de la lista
  // de equipos de la empresa (marca, modelo, serial, HP…).
  const ficha = hvdModoActual === 'seguridad' ? null : _fichaEquipoEmpresa(equipo);
  if (ficha) specs = { ...ficha, ...Object.fromEntries(Object.entries(specs).filter(([, v]) => String(v ?? '').trim())) };

  // Repuestos del equipo (solo en modo operación; los de seguridad no llevan).
  let repuestosHVD = [];
  if (hvdModoActual !== 'seguridad') {
    try { repuestosHVD = await _leerRepuestosHVD(equipo); }
    catch (e) { repuestosHVD = []; }
  }

  const datosExtintor = await lecturaExtintor;
  const extintorSinLeer = !!lecturaExtintor && !datosExtintor; // sin esos campos no hay nada que guardar
  if (hvdEquipoActual !== equipo) return; // se cambió de equipo mientras cargaba

  // Los operarios ven la Hoja de Vida en SOLO LECTURA: no pueden cambiar la
  // foto, editar las especificaciones ni los repuestos (solo los admin).
  const soloLectura = !esAdmin();
  // Los fijos de "Otros equipos" no están en Inventario de Equipos: su
  // historial es el de órdenes, como los de operación.
  const fijo = hvdModoActual === 'seguridad' ? _otroEquipoFijo(equipo) : null;
  const conComentarios = hvdModoActual === 'seguridad' && !fijo;

  // La foto del equipo se abre en el visor (js/fotos.js) para agrandarla.
  const fotoHtml = specs.FotoDriveFileId
    ? `<a id="hvdFotoA" href="#" target="_blank" rel="noopener" data-visor-foto="${esc(specs.FotoDriveFileId)}" data-titulo="Foto de ${esc(equipo)}" data-onclick="return _verFotoEnVisor(this)" aria-label="Ver la foto del equipo en grande" style="display:block;max-width:320px"><img id="hvdFotoImg" src="" style="width:100%;max-width:320px;border-radius:8px;border:1px solid var(--border);display:block" alt="Foto del equipo"></a>`
    : `<div id="hvdFotoImg" style="width:100%;max-width:320px;height:180px;background:var(--surface2);border:1px dashed var(--border);border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--text3);font-size:13px">Sin foto</div>`;

  cont.innerHTML = `
    ${fijo && fijo.deBaja ? '<div class="hvd-aviso-baja">Este equipo está dado de baja. Su hoja de vida se conserva como registro.</div>' : ''}
    ${fijo && fijo.anterior ? '<div class="hvd-aviso-baja">Este es un nombre anterior. Los extintores ahora están con su codificación, del C1 al C18. Lo que se guardó aquí se conserva como registro.</div>' : ''}
    <div class="grid-lista-detalle" style="--lista-w:320px;gap:20px;margin-bottom:20px">
      <div>
        ${fotoHtml}
        ${soloLectura ? '' : `<label class="btn btn-ghost" style="display:inline-flex;margin-top:8px;font-size:12px;cursor:pointer">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg> ${specs.FotoDriveFileId ? 'Cambiar foto' : 'Agregar foto'}
          <input type="file" accept="image/*" style="display:none" data-onchange="hvdSubirFoto(this)">
        </label>`}
        <div id="hvdFotoMsg" style="font-size:12px;margin-top:4px"></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">
        ${_htmlCamposExtintor(fijo, datosExtintor, soloLectura, extintorSinLeer)}
        ${_camposSpecsParaEquipo(equipo).map(c => `<div class="field ancho-completo"${c.full ? '' : ''}><label for="${c.id}">${esc(c.label)}</label><input id="${c.id}"${c.type ? ` type="${c.type}"` : ''} value="${esc(specs[c.col] || '')}"${soloLectura ? ' readonly' : ''}></div>`).join('')}
      </div>
    </div>
    ${hvdModoActual === 'seguridad' ? '' : `
    <div style="margin-bottom:20px;border:1px solid var(--border);border-radius:12px;background:var(--surface);overflow:hidden">
      <div style="padding:12px 16px;background:var(--surface2);border-bottom:1px solid var(--border);display:flex;align-items:center;gap:8px;font-weight:700;color:var(--brand);font-size:13px">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>
        REPUESTOS DEL EQUIPO
      </div>
      <div style="padding:14px 16px">
        ${_htmlTablaRepuestos('hvd_tbody_repuestos', repuestosHVD)}
        ${soloLectura ? '' : `<button class="btn-add-row" data-onclick="hvdAgregarFilaRepuesto()" style="margin-top:10px">+ Agregar repuesto</button>`}
      </div>
    </div>`}
    <div id="hvdInsumos"></div>
    ${soloLectura
      ? `<div style="display:inline-flex;align-items:center;gap:7px;font-size:13px;color:var(--text3);background:var(--surface2);border:1px solid var(--border);border-radius:999px;padding:6px 14px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Solo lectura — un administrador puede editar la hoja de vida</div>`
      : extintorSinLeer ? '' : `<button class="btn btn-primary" data-onclick="hvdGuardarSpecs()"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> ${_textoGuardarHVD(fijo)}</button>`}
    <div id="hvdSpecsMsg" style="margin-top:8px;font-size:13px"></div>
    ${fijo && fijo.extintor ? '<div id="hvdRecargas" style="margin-top:28px"></div>' : ''}

    <div style="margin-top:28px">
      <div style="font-weight:700;color:var(--brand);font-size:14px;margin-bottom:10px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg> ${conComentarios ? 'Comentarios (los que se agreguen desde Inventario de Equipos de Seguridad)' : 'Historial de mantenimientos (órdenes cerradas y repuestos cambiados sin orden)'}</div>
      <div id="hvdHistorial" class="desplazable"></div>
    </div>`;
  // En celular la hoja de vida queda debajo de la lista: al elegir otro
  // equipo se lleva la vista hasta ella, ya dibujada (con "Cargando…" la
  // página todavía no alcanzaba). No al recargar el mismo equipo, por
  // ejemplo después de subirle una foto.
  if (otroEquipo && hvdEquipoActual === equipo && window.innerWidth <= 720) {
    document.getElementById('hvdTitulo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (specs.FotoDriveFileId) {
    _obtenerDataUrlFoto(specs.FotoDriveFileId).then(url => {
      const img = document.getElementById('hvdFotoImg');
      if (img && url) img.src = url;
      const a = document.getElementById('hvdFotoA');
      if (a && url) a.href = url;
    });
  }

  if (fijo && fijo.extintor) _renderRecargasExtintor(equipo);
  if (conComentarios) {
    _renderComentariosEquipoSeguridad(equipo); // aquí "equipo" es la Codificación
  } else {
    _renderHistorialOrdenesEquipo(equipo);
  }
  await _renderInsumosBotiquin(equipo, fijo);
}

/** La ubicación solo la llevan los botiquines y las camillas: su columna se
 *  agrega a la hoja al guardar el primero, no por abrir una hoja de vida. */
async function _columnasParaGuardarHVD(datos) {
  if (!('Ubicacion' in datos)) return HVD_EQUIPOS_COLS;
  const encabezados = await asegurarHoja(SH.hvdEquipos, HVD_EQUIPOS_COLS);
  if (!encabezados.includes('Ubicacion')) delete _cacheEncabezadosHoja[SH.hvdEquipos]; // para que se revisen otra vez, ya con la columna
  return [...HVD_EQUIPOS_COLS, 'Ubicacion'];
}

/** Los extintores y los botiquines no llevan especificaciones técnicas. */
function _textoGuardarHVD(fijo) {
  return fijo && (fijo.botiquin || (fijo.extintor && !fijo.anterior)) ? 'Guardar cambios' : 'Guardar especificaciones';
}

async function hvdSubirFoto(input) {
  const file = input.files[0];
  if (!file || !hvdEquipoActual) return;
  const msg = document.getElementById('hvdFotoMsg');
  msg.style.color = 'var(--text3)'; msg.textContent = 'Subiendo…';
  try {
    const resultado = await subirFotoOrden(file, 'EQUIPO_' + hvdEquipoActual.replace(/\s+/g,'_'), 'Foto de hoja de vida');
    await _actualizarFilaPorClave(SH.hvdEquipos, HVD_EQUIPOS_COLS, 'Equipo', hvdEquipoActual, {
      FotoDriveFileId: resultado.driveFileId,
    });
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Foto actualizada.';
    hvdSeleccionarEquipo(hvdEquipoActual); // recarga para mostrar la foto nueva
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

async function hvdGuardarSpecs() {
  const msg = document.getElementById('hvdSpecsMsg');
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  // Solo se guardan los campos que están en pantalla (las infraestructuras
  // muestran menos). Los que no aparecen no se tocan en la hoja.
  const datos = {};
  HVD_CAMPOS_SPECS.forEach(c => {
    const el = document.getElementById(c.id);
    if (!el) return;
    datos[c.col] = c.type === 'date' ? el.value : el.value.trim();
  });
  // Los repuestos del equipo se guardan junto con las especificaciones (el
  // mismo botón). _leerRepuestosEditorHVD devuelve null si la tabla no está
  // en pantalla (modo seguridad), para no tocar la hoja en ese caso.
  const repuestos = _leerRepuestosEditorHVD();
  const equipo = hvdEquipoActual;
  try {
    const datosExtintor = _leerCamposExtintor(); // ubicación y próxima recarga, si es un extintor
    const insumos = _leerInsumosDePantalla(); // los del botiquín
    if (Object.keys(datos).length) await _actualizarFilaPorClave(SH.hvdEquipos, await _columnasParaGuardarHVD(datos), 'Equipo', equipo, datos);
    if (datosExtintor) {
      await _actualizarFilaPorClave(SH.datosExtintores, DATOS_EXTINTORES_COLS, 'Equipo', equipo, _firmaDatosExtintor(datosExtintor));
      if (hvdEquipoActual === equipo) { document.getElementById('hvdVenceExtintor').value = _textoVence(datosExtintor.Vence); _renderRecargasExtintor(equipo); }
      hvdRenderListaEquipos();
      _avisarRecargasExtintores();
    }
    if (insumos) await _guardarInsumosBotiquin(equipo, insumos);
    if (repuestos !== null) await _guardarRepuestosHVD(equipo, repuestos);
    const txtOk = datosExtintor ? 'Datos del extintor guardados.' : insumos ? 'Botiquín guardado.' : repuestos !== null ? 'Especificaciones y repuestos guardados.' : 'Especificaciones guardadas.';
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> ' + txtOk;
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

/* ── Repuestos del equipo (catálogo por equipo, hoja HVDRepuestos) ── */

// Columnas del editor de repuestos (Hoja de Vida y Empalme de entrega).
const REPUESTOS_EDITOR_ENCABEZADOS = ['Código', 'Repuesto', 'N° de parte', 'Cantidad', 'Crítico', 'Bodega', 'Proveedor', 'Observación', ''];

// HTML de una fila de repuesto en el editor. Se usa tanto al pintar los
// repuestos ya guardados como al agregar una fila nueva (con r = {}). Cada
// campo lleva data-campo: el editor se lee por nombre, no por posición.
function _htmlFilaRepuestoHVD(r) {
  r = r || {};
  // Operarios: repuestos en solo lectura (campos bloqueados, sin botón borrar).
  const ro = !esAdmin() ? ' readonly' : '';
  const dis = !esAdmin() ? ' disabled' : '';
  const td = 'style="padding:3px 4px"';
  return `<tr>
    <td ${td}><input type="text" data-campo="codigo" value="${esc(r.codigo||'')}" placeholder="COD-001" class="mayusculas" data-oninput="_aMayusculas(this)"${ro}></td>
    <td ${td}><input type="text" data-campo="nombre" value="${esc(r.nombre||'')}" placeholder="Nombre del repuesto"${ro}></td>
    <td ${td}><input type="text" data-campo="numeroParte" value="${esc(r.numeroParte||'')}" placeholder="Del fabricante"${ro}></td>
    <td ${td}><input type="text" data-campo="cantidad" value="${esc(r.cantidad||'')}" placeholder="Ej: 2" style="max-width:80px"${ro}></td>
    <td style="padding:3px 4px;text-align:center"><input type="checkbox" data-campo="critico" title="Repuesto crítico"${r.critico ? ' checked' : ''}${dis}></td>
    <td ${td}><select data-campo="bodega" style="min-width:120px"${dis}><option value="">Por confirmar</option>${REPUESTO_BODEGA_OPCIONES.map(o => `<option${o === r.bodega ? ' selected' : ''}>${o}</option>`).join('')}</select></td>
    <td ${td}><input type="text" data-campo="proveedor" value="${esc(r.proveedor||'')}" placeholder="Opcional"${ro}></td>
    <td ${td}><input type="text" data-campo="observacion" value="${esc(r.observacion||'')}" placeholder="Opcional"${ro}></td>
    <td style="padding:3px 4px;text-align:center">${!esAdmin() ? '' : `<button class="btn-del-row" data-onclick="_quitarCercano(this, 'tr')">✕</button>`}</td>
  </tr>`;
}

// Tabla del editor de repuestos, con el tbody que se le indique.
function _htmlTablaRepuestos(tbodyId, repuestos) {
  return `<div class="desplazable">
    <table class="dyn-table tabla-repuestos tabla-simple">
      <thead><tr>${REPUESTOS_EDITOR_ENCABEZADOS.map(h => `<th style="text-align:left;padding:6px 8px;border-bottom:2px solid var(--border);color:var(--text3);font-size:11px;font-weight:700">${h}</th>`).join('')}</tr></thead>
      <tbody id="${tbodyId}">${repuestos.map(_htmlFilaRepuestoHVD).join('')}</tbody>
    </table>
  </div>`;
}

// Agrega una fila vacía al final de la tabla de repuestos.
function hvdAgregarFilaRepuesto(tbodyId) {
  const tb = document.getElementById(tbodyId || 'hvd_tbody_repuestos');
  if (!tb) return;
  tb.insertAdjacentHTML('beforeend', _htmlFilaRepuestoHVD({}));
}

function _repuestoDeFila(f) {
  return { codigo: f.Codigo || '', nombre: f.Nombre || '', cantidad: f.Cantidad || '',
           ubicacion: f.Ubicacion || '', observacion: f.Observacion || '',
           numeroParte: f.NumeroParte || '', critico: f.Critico === 'SI', bodega: f.Bodega || '', proveedor: f.Proveedor || '' };
}

// Lee los repuestos guardados de un equipo (ordenados por el número de fila).
async function _leerRepuestosHVD(equipo) {
  await asegurarHoja(SH.hvdRepuestos, HVD_REPUESTOS_COLS);
  const filas = await leerHojaGenerica(SH.hvdRepuestos);
  return filas
    .filter(f => f.Equipo === equipo)
    .sort((a, b) => (Number(a['#']) || 0) - (Number(b['#']) || 0))
    .map(_repuestoDeFila);
}

// Lee los repuestos escritos en el editor. Devuelve null si la tabla no está
// en pantalla (p. ej. modo seguridad), para que el guardado no toque la hoja.
function _leerRepuestosEditorHVD(tbodyId) {
  const tb = document.getElementById(tbodyId || 'hvd_tbody_repuestos');
  if (!tb) return null;
  return Array.from(tb.querySelectorAll('tr')).map(tr => {
    const valor = campo => (tr.querySelector(`[data-campo="${campo}"]`)?.value || '').trim();
    return { codigo: valor('codigo'), nombre: valor('nombre'), cantidad: valor('cantidad'), ubicacion: '',
             observacion: valor('observacion'), numeroParte: valor('numeroParte'),
             critico: !!tr.querySelector('[data-campo="critico"]')?.checked, bodega: valor('bodega'), proveedor: valor('proveedor') };
  }).filter(r => r.codigo || r.nombre); // se descartan las filas en blanco
}

// Reemplaza TODOS los repuestos de un equipo por la lista dada (borra los
// viejos y agrega los nuevos), igual que se hace con las filas de una orden.
async function _guardarRepuestosHVD(equipo, repuestos) {
  const colsReales = await asegurarHoja(SH.hvdRepuestos, HVD_REPUESTOS_COLS);
  await eliminarFilasDondeCumple(SH.hvdRepuestos, r => r.Equipo === equipo);
  if (!repuestos.length) return;
  const filas = repuestos.map((r, i) => _filaSegunEncabezados(colsReales, {
    Equipo: equipo, '#': i + 1, Codigo: r.codigo || '', Nombre: r.nombre || '', Cantidad: r.cantidad || '',
    Ubicacion: r.ubicacion || '', Observacion: r.observacion || '', NumeroParte: r.numeroParte || '',
    Critico: r.critico ? 'SI' : '', Bodega: r.bodega || '', Proveedor: r.proveedor || '',
  }));
  await appendHoja(SH.hvdRepuestos, filas);
}

/** Actualiza (o crea, si no existe) una fila de una hoja identificándola
 *  por el valor de una columna "clave" (ej. el nombre del equipo) — un
 *  "upsert" genérico para hojas que representan una ficha por elemento,
 *  en vez de un historial que solo crece hacia abajo. */
async function _actualizarFilaPorClave(hoja, cols, colClave, valorClave, datosParciales) {
  // Usa el orden REAL de columnas de la hoja (no el de la constante local):
  // si la hoja creció con columnas agregadas en versiones posteriores,
  // asegurarHoja las añade al final, y ese orden puede no coincidir con el
  // de la constante — indexar por posición contra la constante desalinearía
  // los datos silenciosamente.
  const colsReales = await asegurarHoja(hoja, cols);
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken };
  const resp = await fetch(base + '/values/' + encodeURIComponent(hoja + '!A:ZZ'), { headers: hdrs });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
  // Si esta lectura falla por cualquier otro motivo (permisos, rate limit,
  // etc.) NO se puede seguir: antes, un error aquí se interpretaba
  // silenciosamente como "la hoja está vacía", así que nunca encontraba la
  // fila a actualizar y terminaba agregando una fila nueva (casi en blanco)
  // cada vez, duplicando datos en vez de corregir el registro existente.
  if (!resp.ok) {
    const txt = await resp.text();
    let msg = 'Error ' + resp.status;
    try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('No se pudo leer la hoja ' + hoja + ' antes de actualizar: ' + msg);
  }
  const d = await resp.json();
  const valores = d.values || [];
  const idxCol = colsReales.indexOf(colClave);

  let filaExistente = null, numeroFila = -1;
  for (let i = 1; i < valores.length; i++) {
    if ((valores[i][idxCol] || '') === valorClave) { filaExistente = valores[i]; numeroFila = i + 1; break; }
  }

  const filaCompleta = colsReales.map((c, i) => {
    if (c === colClave) return valorClave;
    if (Object.prototype.hasOwnProperty.call(datosParciales, c)) return datosParciales[c];
    return filaExistente ? (filaExistente[i] || '') : '';
  });

  const colFin = numToCol(colsReales.length - 1);
  if (numeroFila > 0) {
    const putResp = await fetch(base + '/values/' + encodeURIComponent(hoja + `!A${numeroFila}:${colFin}${numeroFila}`) + '?valueInputOption=RAW', {
      method: 'PUT', headers: { ...hdrs, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [filaCompleta] })
    });
    if (!putResp.ok) throw new Error('No se pudo actualizar la fila en ' + hoja + ' (HTTP ' + putResp.status + ')');
    _invalidarCacheHoja(hoja);
  } else {
    await appendHoja(hoja, [filaCompleta]); // ya invalida la caché de "hoja" internamente
  }
}

/** Igual que _actualizarFilaPorClave, pero para actualizar MUCHAS filas de
 *  una sola hoja en un solo viaje (1 lectura + 1 escritura), en vez de una
 *  lectura+escritura POR fila — necesario para no agotar la cuota de
 *  "Read requests per minute" de Sheets cuando se escriben de una vez
 *  datos de muchos equipos (horas base, estado de los informes...).
 *  cambiosPorClave: { [valorDeLaClave]: { columna: valor, ... } } — si la
 *  clave no existe todavía en la hoja, agrega una fila nueva al final. */
async function _actualizarFilasPorClaveEnLote(hoja, cols, colClave, cambiosPorClave) {
  const claves = Object.keys(cambiosPorClave);
  if (!claves.length) return;

  const colsReales = await asegurarHoja(hoja, cols);
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  const resp = await fetch(base + '/values/' + encodeURIComponent(hoja + '!A:ZZ'), { headers: { Authorization: hdrs.Authorization } });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
  if (!resp.ok) {
    const txt = await resp.text();
    let msg = 'Error ' + resp.status;
    try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('No se pudo leer la hoja ' + hoja + ' antes de actualizar: ' + msg);
  }
  const d = await resp.json();
  const idxCol = colsReales.indexOf(colClave);
  const filasExistentes = (d.values || []).slice(1); // sin encabezado

  // Solo se escriben las filas que cambian (cada una en su rango, todas en
  // una sola petición) y las nuevas se anexan al final. Antes se reescribía
  // la hoja completa con lo que este equipo había leído: si otro celular
  // guardaba algo en esos segundos, se perdía.
  const colFin = numToCol(colsReales.length - 1);
  const clavesEncontradas = new Set();
  const rangosCambiados = [];
  filasExistentes.forEach((fila, i) => {
    const valorClave = fila[idxCol];
    const cambios = cambiosPorClave[valorClave];
    if (!cambios || clavesEncontradas.has(valorClave)) return;
    clavesEncontradas.add(valorClave);
    const numeroFila = i + 2; // +1 encabezado, +1 base 1
    rangosCambiados.push({
      range: hoja + `!A${numeroFila}:${colFin}${numeroFila}`,
      values: [colsReales.map((c, j) => Object.prototype.hasOwnProperty.call(cambios, c) ? cambios[c] : (fila[j] || ''))],
    });
  });

  const filasNuevas = claves.filter(k => !clavesEncontradas.has(k)).map(k => {
    const cambios = cambiosPorClave[k];
    return colsReales.map(c => {
      if (c === colClave) return k;
      return Object.prototype.hasOwnProperty.call(cambios, c) ? cambios[c] : '';
    });
  });

  if (rangosCambiados.length) {
    const putResp = await fetch(base + '/values:batchUpdate', {
      method: 'POST', headers: hdrs, body: JSON.stringify({ valueInputOption: 'RAW', data: rangosCambiados }),
    });
    if (putResp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
    if (!putResp.ok) throw new Error('No se pudo guardar el lote de cambios en ' + hoja + ' (HTTP ' + putResp.status + ')');
  }
  if (filasNuevas.length) await appendHoja(hoja, filasNuevas);
  _invalidarCacheHoja(hoja);
}
