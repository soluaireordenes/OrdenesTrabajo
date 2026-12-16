/* ══════════════════════════════════════════════
   GOBIERNO DE LA CONFIGURACIÓN (Configuración → Gobierno)

   • PERMISOS DEL EDITOR por módulo, en cada sede: qué partes de la
     configuración puede proponer cada editor (por su correo). Sin permisos
     publicados, un editor propone en todo, como hasta ahora.
   • APROBACIÓN DE CUATRO OJOS: nadie publica su propio cambio (el de un
     administrador también queda por aprobar) y, si se pide, hacen falta
     dos administradores distintos para publicarlo.
   • EXPORTAR / IMPORTAR la configuración: un archivo con lo publicado de la
     sede, para respaldo o para llevar un formato, una lista o unas reglas
     a otra sede (el "formato maestro": se exporta en una y se importa en
     la otra; los equipos que esa sede no tiene se quitan).

   Los permisos y la aprobación solo los cambia un administrador (un editor
   no puede proponerlos). Se carga ANTES de configuracion.js.
══════════════════════════════════════════════ */

const GOV_TIPOS = ['permisos'];
// Los módulos de Configuración y los tipos de cada uno.
const GOV_MODULOS = {
  formatos: { nombre: 'Formatos de lectura', tipos: ['pestana', 'formato'] },
  biblioteca: { nombre: 'Biblioteca de variables', tipos: ['variable'] },
  listas: { nombre: 'Listas', tipos: ['lista'] },
  plantillas: { nombre: 'Plantillas de orden', tipos: ['plantilla'] },
  alertas: { nombre: 'Alertas', tipos: ['alerta'] },
  automatizacion: { nombre: 'Automatización', tipos: ['regla', 'sla', 'cierre'] },
  activos: { nombre: 'Activos y fallas', tipos: ['activos', 'fallas'] },
  informes: { nombre: 'Informes y tableros', tipos: ['pdf', 'kpi'] },
};
const GOV_RE_CORREO = /^[^\s@<>,;"'()]+@[^\s@<>,;"'()]+\.[A-Za-z]{2,}$/;

/* ── Revisión de lo que se lee de la hoja ── */

function _govValidarPermisos(d) {
  if (!d || typeof d !== 'object') return null;
  const editores = {};
  const lista = d.editores && typeof d.editores === 'object' && !Array.isArray(d.editores) ? d.editores : {};
  Object.entries(lista).slice(0, 100).forEach(([correo, mods]) => {
    const c = String(correo || '').trim().toLowerCase();
    if (!GOV_RE_CORREO.test(c) || c.length > 120) return;
    editores[c] = (Array.isArray(mods) ? mods : []).filter(m => Object.prototype.hasOwnProperty.call(GOV_MODULOS, m));
  });
  return { nombre: 'Permisos y aprobación', editores, porDefecto: d.porDefecto === 'ninguno' ? 'ninguno' : 'todos',
    cuatroOjos: !!d.cuatroOjos, aprobaciones: Number(d.aprobaciones) === 2 ? 2 : 1 };
}

function _govValidar(tipo, datos) { return tipo === 'permisos' ? _govValidarPermisos(datos) : null; }

function _govPermisos(sede = operacionActual) {
  const p = _cfgActivos(sede, 'permisos')[0];
  return p ? p.Datos : null;
}

function _govModuloDe(tipo) {
  return Object.keys(GOV_MODULOS).find(m => GOV_MODULOS[m].tipos.includes(tipo)) || '';
}

/** ¿Puede quien entró cambiar (o proponer) este tipo de configuración en la sede? */
function _govPuedeCambiar(tipo, sede = operacionActual) {
  if (tipo === 'permisos') return esAdmin();
  if (esAdmin()) return true;
  if (!esEditor()) return false;
  const p = _govPermisos(sede);
  if (!p) return true;
  const correo = String(currentUser?.email || '').trim().toLowerCase();
  const mods = Object.prototype.hasOwnProperty.call(p.editores, correo) ? p.editores[correo] : (p.porDefecto === 'todos' ? Object.keys(GOV_MODULOS) : []);
  return mods.includes(_govModuloDe(tipo));
}

function _govMensajeSinPermiso(tipo) {
  return `No tienes permiso para proponer cambios en "${(GOV_MODULOS[_govModuloDe(tipo)] || {}).nombre || CFG_TIPOS[tipo]}" en esta sede. Pídeselo a un administrador.`;
}

/** Con cuatro ojos, un administrador tampoco publica directo su cambio. */
function _govCuatroOjos(sede = operacionActual) {
  const p = _govPermisos(sede);
  return !!(p && p.cuatroOjos);
}

/** Cuántas aprobaciones (de administradores distintos de quien lo propuso) necesita un cambio. */
function _govAprobacionesNecesarias(sede = operacionActual) {
  const p = _govPermisos(sede);
  return p && p.cuatroOjos ? p.aprobaciones : 1;
}

/* ── Exportar / importar ── */

const GOV_FORMATO_ARCHIVO = 'configuracion-ordenes-trabajo';
// Orden al importar: lo que otros usan va primero.
const GOV_ORDEN_IMPORTAR = ['pestana', 'variable', 'lista', 'plantilla', 'formato', 'activos', 'fallas', 'alerta', 'regla', 'sla', 'cierre', 'pdf', 'kpi'];

function _govDescargar(nombre, texto) {
  const blob = new Blob([texto], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** El archivo con la configuración publicada de la sede (lo último de cada elemento; sin los permisos). */
function _govArmarExportacion(sede = operacionActual) {
  const elementos = _cfgDe(sede).publicada.filter(x => x.Tipo !== 'permisos' && x.Estado !== 'Programado')
    .map(x => ({ Id: x.Id, Tipo: x.Tipo, Nombre: x.Nombre, Version: x.Version, Estado: x.Programado ? x.Programado.estado : x.Estado, Datos: _cfgUltimosDatos(x) }));
  return { formato: GOV_FORMATO_ARCHIVO, version: 1, sede, nombreSede: OPERACIONES[sede]?.nombre || sede, exportado: new Date().toISOString(), por: _cfgUsuario(), elementos };
}

function cfgExportarConfiguracion() {
  const datos = _govArmarExportacion();
  if (!datos.elementos.length) { aviso('Esta sede todavía no tiene configuración publicada para exportar.', 'advertencia'); return; }
  const fecha = _isoLocal(new Date());
  _govDescargar(`configuracion-${operacionActual}-${fecha}.json`, JSON.stringify(datos, null, 1));
  aviso(`Se descargó la configuración de ${datos.nombreSede} (${datos.elementos.length} elementos).`, 'exito');
}

let _govImportacion = null; // { origen, filas: [{ el, accion, avisos, marcado }] }

/** Revisa un archivo exportado: cada elemento, cómo entra en esta sede y qué hay que saber. */
function _govAnalizarImportacion(json, sede = operacionActual) {
  if (!json || json.formato !== GOV_FORMATO_ARCHIVO || !Array.isArray(json.elementos)) return { error: 'Ese archivo no es una configuración exportada desde la app.' };
  const equiposSede = new Set(_cfgEquiposDeSede(sede).flatMap(g => g.equipos));
  const filas = [];
  json.elementos.slice(0, 300).forEach(x => {
    if (!x || !CFG_RE_ID.test(String(x.Id || '')) || !Object.prototype.hasOwnProperty.call(CFG_TIPOS, x.Tipo) || x.Tipo === 'permisos') return;
    let datos = _cfgValidar(x.Tipo, x.Datos);
    if (!datos) return;
    const avisos = [];
    if (Array.isArray(datos.equipos) && datos.equipos.length) {
      const fuera = datos.equipos.filter(e => !equiposSede.has(e));
      if (fuera.length) {
        avisos.push(`${fuera.length === 1 ? 'Se quita' : 'Se quitan'} ${fuera.slice(0, 5).join(', ')}${fuera.length > 5 ? '…' : ''}: no ${fuera.length === 1 ? 'está' : 'están'} en esta sede.`);
        datos = { ...datos, equipos: datos.equipos.filter(e => equiposSede.has(e)) };
      }
      if (x.Tipo === 'formato' && !datos.equipos.length) avisos.push('Queda sin equipos: elígelos al abrirlo después.');
    }
    const aqui = _cfgItem(sede, x.Id);
    const igual = aqui && JSON.stringify(_cfgUltimosDatos(aqui)) === JSON.stringify(datos);
    filas.push({ el: { Id: x.Id, Tipo: x.Tipo, Nombre: _cfgTexto(x.Nombre, 80) || _cfgNombreDe(x.Tipo, datos), Datos: datos },
      accion: igual ? 'igual' : aqui ? 'reemplaza' : 'nuevo', version: aqui ? aqui.Version : 0, avisos, marcado: !igual && (x.Tipo !== 'formato' || datos.equipos.length > 0) });
  });
  // Un formato necesita su pestaña: la de aquí o una que venga en el archivo.
  filas.filter(f => f.el.Tipo === 'formato' && !f.el.Datos.base).forEach(f => {
    const clave = f.el.Datos.pestana;
    const hayAqui = _cfgPestanasParaEditar(sede).some(p => p.key === clave);
    const viene = filas.find(g => g.el.Tipo === 'pestana' && _cfgClavePestana(g.el) === clave);
    if (!hayAqui && !viene) { f.avisos.push('Su pestaña de Reportes no está en esta sede ni en el archivo.'); f.marcado = false; f.sinPestana = true; }
    else if (!hayAqui && viene) f.avisos.push(`Necesita la pestaña "${viene.el.Nombre}" (va en el archivo: márcala también).`);
  });
  filas.sort((a, b) => GOV_ORDEN_IMPORTAR.indexOf(a.el.Tipo) - GOV_ORDEN_IMPORTAR.indexOf(b.el.Tipo));
  return { origen: _cfgTexto(json.nombreSede || json.sede, 60) || 'otra sede', exportado: String(json.exportado || ''), filas };
}

async function cfgImportarConfiguracion(input) {
  const archivo = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!archivo) return;
  if (archivo.size > 2 * 1024 * 1024) { aviso('El archivo es muy grande para ser una configuración (más de 2 MB).', 'error'); return; }
  let json;
  try { json = JSON.parse(await archivo.text()); } catch (_) { aviso('No se pudo leer el archivo: no es un JSON válido.', 'error'); return; }
  const r = _govAnalizarImportacion(json);
  if (r.error) { aviso(r.error, 'error'); return; }
  if (!r.filas.length) { aviso('El archivo no trae nada que se pueda importar.', 'advertencia'); return; }
  _govImportacion = r;
  renderCfgGobierno();
}

function _govMarcarImportar(i, si) { const f = _govImportacion && _govImportacion.filas[Number(i)]; if (f && !f.sinPestana) f.marcado = !!si; }
function cfgCancelarImportacionConfig() { _govImportacion = null; renderCfgGobierno(); }

async function cfgAplicarImportacion() {
  const imp = _govImportacion;
  if (!imp) return;
  const elegidas = imp.filas.filter(f => f.marcado && f.accion !== 'igual');
  if (!elegidas.length) { aviso('Marca al menos un elemento para importar.', 'advertencia'); return; }
  const sinPermiso = elegidas.find(f => !_govPuedeCambiar(f.el.Tipo));
  if (sinPermiso) { aviso(_govMensajeSinPermiso(sinPermiso.el.Tipo), 'error'); return; }
  if (!(await confirmarAccion({ titulo: `¿Importar ${elegidas.length} elemento${elegidas.length === 1 ? '' : 's'}?`,
    texto: esAdmin() && !_govCuatroOjos() ? 'Se publican en esta sede (quedan en el historial y se pueden deshacer).' : 'Quedan como propuestas para que un administrador las apruebe.',
    aceptar: 'Importar' }))) return;
  const sede = operacionActual;
  const hechos = [], fallas = [];
  for (const f of elegidas) {
    try {
      const actual = _cfgItem(sede, f.el.Id);
      const r = await _cfgGuardarCambio(sede, { Id: f.el.Id, Tipo: f.el.Tipo, Datos: f.el.Datos, Estado: 'Activo' },
        { accion: actual ? (actual.Estado === 'Archivado' ? 'activar' : 'editar') : 'crear', versionBase: actual ? actual.Version : 0, motivo: `Importado de ${imp.origen}` });
      hechos.push(r.publicado ? f.el.Nombre : `${f.el.Nombre} (${r.codigo})`);
    } catch (e) { fallas.push(`${f.el.Nombre}: ${e.message}`); }
  }
  _govImportacion = null;
  renderConfiguracion();
  if (fallas.length) aviso(`Importados ${hechos.length}; no se pudo: ${fallas.join(' · ')}`, 'error');
  else aviso(`Importados: ${hechos.join(', ')}.`, 'exito');
}

/* ── Lo que cambió ── */

function _govCambios(tipo, antes, d) {
  const texto = x => `${Object.keys(x.editores).length ? Object.entries(x.editores).map(([c, m]) => `${c}: ${m.length ? m.map(k => GOV_MODULOS[k].nombre).join(', ') : 'nada'}`).join('; ') : 'sin editores con permisos propios'}`
    + ` · los demás editores: ${x.porDefecto === 'todos' ? 'todo' : 'nada'} · ${x.cuatroOjos ? `cuatro ojos (${x.aprobaciones} aprobación${x.aprobaciones === 1 ? '' : 'es'})` : 'sin cuatro ojos'}`;
  return !antes ? [`Permisos: ${texto(d)}.`] : texto(antes) === texto(d) ? [] : [`Permisos: ${texto(d)} (antes ${texto(antes)}).`];
}

/* ── Pantalla: Configuración → Gobierno ── */

function renderCfgGobierno() {
  const cont = document.getElementById('cfgGobierno');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'gobierno') { cont.innerHTML = String(_govHtmlEditor()); return; }
  if (_govImportacion) { cont.innerHTML = String(_govHtmlImportacion()); return; }
  const sede = operacionActual;
  const item = _cfgDe(sede).publicada.find(x => x.Tipo === 'permisos');
  const p = item && item.Estado !== 'Archivado' ? item.Datos : null;
  const correo = String(currentUser?.email || '').toLowerCase();
  const mios = esEditor() ? Object.keys(GOV_MODULOS).filter(m => _govPuedeCambiar(GOV_MODULOS[m].tipos[0])) : [];
  cont.innerHTML = String(html`
    <h3 class="cfg-h3">Permisos y aprobación</h3>
    ${esAdmin() ? html`
      <p class="cap-sub cfg-p">Qué puede proponer cada editor en esta sede y cuántos administradores tienen que aprobar un cambio. Solo un administrador lo cambia.</p>
      <div class="cfg-acciones"><button type="button" class="btn btn-primary" data-onclick="cfgEditarPermisos()">${item ? 'Cambiar' : 'Definir'} permisos</button>
        ${item ? _cfgHtmlEstadoItem(sede, item) : html`<span class="cap-sub">Hoy: los editores proponen en todo y un administrador publica.</span>`}</div>
      ${p ? html`<div class="card mb-16"><div class="card-body relleno-14 cap-sub">${_govCambios('permisos', null, p)[0].replace(/^Permisos: /, '')}</div></div>` : ''}`
      : html`<div class="card mb-16"><div class="card-body relleno-14 cap-sub">En esta sede puedes proponer cambios en: <b>${mios.length ? mios.map(m => GOV_MODULOS[m].nombre).join(', ') : 'nada'}</b>${p && Object.prototype.hasOwnProperty.call(p.editores, correo) ? '' : ' (los permisos de todos los editores)'}.</div></div>`}

    <h3 class="cfg-h3">Exportar e importar la configuración</h3>
    <p class="cap-sub cfg-p">Un archivo con lo publicado en esta sede: sirve de respaldo y para llevar formatos, listas, plantillas, reglas o indicadores a otra sede (el "formato maestro": se exporta aquí y se importa allá). Los equipos que la otra sede no tiene se quitan.</p>
    <div class="cfg-acciones">
      <button type="button" class="btn btn-ghost" data-onclick="cfgExportarConfiguracion()">Exportar la configuración</button>
      <label class="btn btn-ghost cfg-subir">Importar un archivo…
        <input type="file" accept=".json,application/json" aria-label="Importar una configuración exportada" data-onchange="cfgImportarConfiguracion(this)"></label>
    </div>`);
}

function _govHtmlImportacion() {
  const imp = _govImportacion;
  const acciones = { nuevo: 'Nuevo aquí', reemplaza: 'Reemplaza lo de aquí', igual: 'Igual a lo de aquí' };
  return html`
    <div class="card"><div class="card-head">Importar configuración de ${imp.origen}${imp.exportado ? html` <span class="cfg-sub">(exportada el ${fmtFecha(imp.exportado)})</span>` : ''}</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">Marca lo que quieres traer a ${OPERACIONES[operacionActual]?.nombre || operacionActual}. ${esAdmin() && !_govCuatroOjos() ? 'Se publica al importar.' : 'Queda como propuesta.'}</p>
        <div class="desplazable"><table class="tabla-datos cfg-tabla">
          <thead><tr><th><span class="solo-lector">Importar</span></th><th>Elemento</th><th>Tipo</th><th>Aquí</th><th>Para tener en cuenta</th></tr></thead>
          <tbody>${imp.filas.map((f, i) => html`<tr${f.accion === 'igual' ? html.crudo(' class="cfg-fila-archivada"') : ''}>
            <td><input type="checkbox" aria-label="Importar ${f.el.Nombre}"${f.marcado ? html.crudo(' checked') : ''}${f.accion === 'igual' || f.sinPestana ? html.crudo(' disabled') : ''} data-onchange="_govMarcarImportar(${i}, this.checked)"></td>
            <td class="cfg-fuerte">${f.el.Nombre}</td><td>${CFG_TIPOS[f.el.Tipo]}</td><td>${acciones[f.accion]}${f.version ? html` <span class="cfg-sub">(v${f.version})</span>` : ''}</td>
            <td>${f.avisos.length ? f.avisos.join(' ') : '—'}</td></tr>`)}</tbody></table></div>
        <div class="cfg-acciones" style="margin-top:12px">
          <button type="button" class="btn btn-primary" data-onclick="cfgAplicarImportacion()">Importar lo marcado</button>
          <button type="button" class="btn btn-ghost" data-onclick="cfgCancelarImportacionConfig()">Cancelar</button>
        </div>
      </div></div>`;
}

function cfgEditarPermisos() {
  if (!esAdmin()) return;
  const item = _cfgDe(operacionActual).publicada.find(x => x.Tipo === 'permisos');
  if (item && _cfgAvisarPendiente(item.Id)) return;
  _cfgEdicion = item
    ? { sub: 'gobierno', tipo: 'permisos', id: item.Id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))), volverActivo: item.Estado === 'Archivado' }
    : { sub: 'gobierno', tipo: 'permisos', id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: _govValidarPermisos({}) };
  renderCfgGobierno();
}

function _govHtmlEditor() {
  const d = _cfgEdicion.datos;
  const correos = Object.keys(d.editores);
  return html`
    <div class="card"><div class="card-head">Permisos y aprobación</div>
      <div class="card-body relleno-18">
        <h3 class="cfg-h3">Editores con permisos propios</h3>
        <p class="cap-sub cfg-p">Por el correo con el que entra cada editor. Marca en qué puede proponer cambios.</p>
        ${correos.length ? html`<div class="desplazable"><table class="tabla-datos cfg-tabla gov-tabla">
          <thead><tr><th>Editor</th>${Object.values(GOV_MODULOS).map(m => html`<th>${m.nombre}</th>`)}<th><span class="solo-lector">Acciones</span></th></tr></thead>
          <tbody>${correos.map(c => html`<tr><td class="cfg-fuerte">${c}</td>
            ${Object.keys(GOV_MODULOS).map(m => html`<td><input type="checkbox" aria-label="${GOV_MODULOS[m].nombre} para ${c}"${d.editores[c].includes(m) ? html.crudo(' checked') : ''} data-onchange="_govPermiso(${html.arg(c)}, ${html.arg(m)}, this.checked)"></td>`)}
            <td><button type="button" class="btn btn-ghost btn-sm" data-onclick="_govQuitarEditor(${html.arg(c)})">Quitar</button></td></tr>`)}</tbody></table></div>` : ''}
        <div class="cfg-agregar"><input id="govNuevoCorreo" maxlength="120" placeholder="correo@empresa.com" aria-label="Correo del editor"><button type="button" class="btn btn-ghost btn-sm" data-onclick="_govAgregarEditor()">Agregar editor</button></div>
        <div id="govMsg" class="mensaje-error" role="status"></div>
        <div class="field" style="margin-top:12px"><label for="govPorDefecto">Los demás editores pueden proponer en</label>
          <select id="govPorDefecto" data-onchange="_cfgEditarValor('porDefecto', this.value)">
            <option value="todos"${d.porDefecto === 'todos' ? html.crudo(' selected') : ''}>Todo</option>
            <option value="ninguno"${d.porDefecto === 'ninguno' ? html.crudo(' selected') : ''}>Nada (solo ven)</option></select></div>
        <h3 class="cfg-h3">Aprobación</h3>
        <label class="cfg-check"><input type="checkbox" id="govCuatroOjos"${d.cuatroOjos ? html.crudo(' checked') : ''} data-onchange="_govCuatroOjosValor(this.checked)"> Cuatro ojos: nadie publica su propio cambio (el de un administrador también queda por aprobar)</label>
        ${d.cuatroOjos ? html`<div class="field" style="margin-top:8px"><label for="govAprobaciones">Aprobaciones para publicar</label>
          <select id="govAprobaciones" data-onchange="_cfgEditarValor('aprobaciones', this.value)">
            <option value="1"${Number(d.aprobaciones) === 1 ? html.crudo(' selected') : ''}>1 administrador distinto de quien lo propuso</option>
            <option value="2"${Number(d.aprobaciones) === 2 ? html.crudo(' selected') : ''}>2 administradores distintos (doble aprobación)</option></select></div>` : ''}
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _govPermiso(correo, modulo, si) {
  const d = _cfgEdicion.datos;
  if (!d.editores[correo] || !Object.prototype.hasOwnProperty.call(GOV_MODULOS, modulo)) return;
  d.editores[correo] = d.editores[correo].filter(m => m !== modulo).concat(si ? [modulo] : []);
}

function _govAgregarEditor() {
  const el = document.getElementById('govNuevoCorreo');
  const c = String(el?.value || '').trim().toLowerCase();
  const msg = document.getElementById('govMsg');
  if (!GOV_RE_CORREO.test(c)) { if (msg) msg.textContent = 'Escribe un correo válido.'; return; }
  const d = _cfgEdicion.datos;
  if (!d.editores[c]) d.editores[c] = [];
  _cfgRepintarEditor();
}

function _govQuitarEditor(correo) { delete _cfgEdicion.datos.editores[correo]; _cfgRepintarEditor(); }
function _govCuatroOjosValor(si) { _cfgEdicion.datos.cuatroOjos = !!si; _cfgRepintarEditor(); }

function _govPrepararPermisos(sede, e) {
  if (!esAdmin()) return { error: 'Solo un administrador cambia los permisos.' };
  return { datos: _govValidarPermisos(e.datos) };
}
