/* ══════════════════════════════════════════════
   AUTOMATIZACIÓN SIN CÓDIGO (Configuración → Automatización)

   Tres cosas que un editor propone y un administrador publica, como el
   resto de la configuración de la sede (CfgPublicada, con versiones,
   aprobación e historial):

   • REGLAS: "cuando se guarde una lectura de [pestaña] y [variable] cumpla
     [condición] → proponer una orden de trabajo (con una plantilla) y/o
     decirle algo al técnico". La condición puede ser un valor (mayor,
     menor, fuera del rango, queda en una opción) o "cada N" de un contador
     u horómetro: el plan por uso (cada 2.000 h, cambio de aceite). La orden
     NO se guarda sola: se abre "Nueva orden" ya llena para revisarla,
     firmarla y enviarla a aprobación, como cualquier otra; y si ya hay una
     orden abierta de esa regla para ese equipo, no se propone otra.
   • TIEMPOS DE ATENCIÓN (SLA): horas para cerrar una orden según su
     prioridad. Las órdenes abiertas muestran "Vence en…" o "Fuera de
     tiempo hace…".
   • REQUISITOS PARA CERRAR: lo que tiene que tener una orden (de todos los
     tipos o de algunos) para cerrarse: firma de quien recibe, horas del
     equipo, tiempo real, todas las tareas hechas.

   Se carga ANTES de configuracion.js: sus validaciones se usan al leer la
   configuración guardada en el equipo, apenas arranca la app.
══════════════════════════════════════════════ */

const AUTO_TIPOS = ['regla', 'sla', 'cierre'];
const AUTO_CONDICIONES = { mayor: 'Mayor que', menor: 'Menor que', fuera: 'Fuera del rango', igual: 'Queda en', cada: 'Cada (contador u horómetro)' };
const AUTO_ESTADOS_ABIERTOS = ['Borrador', 'Pendiente', 'Aprobada', 'En ejecución'];
// Las prioridades de la más a la menos urgente (así se leen los tiempos).
const AUTO_PRIORIDADES_ORDEN = ['Urgente', 'Alta', 'Media', 'Baja'];
const AUTO_REQUISITOS = { firma: 'Firma del técnico que la ejecuta', horas: 'Horas del equipo (horómetro)', tiempo: 'Tiempo real del trabajo', tareas: 'Todas las tareas marcadas como hechas' };

/* ── Revisión de lo que se lee de la hoja ── */

function _autoValidarRegla(d) {
  if (!d || typeof d !== 'object') return null;
  const nombre = _cfgTexto(d.nombre, 60);
  const hoja = String(d.hoja || ''), pestana = String(d.pestana || ''), col = String(d.col || '');
  const tipoCampo = d.tipoCampo === 'lista' ? 'lista' : 'numero';
  const condicion = Object.prototype.hasOwnProperty.call(AUTO_CONDICIONES, d.condicion) ? d.condicion : '';
  if (!nombre || !/^[A-Za-z][A-Za-z0-9]{1,60}$/.test(hoja) || !CFG_RE_CLAVE.test(pestana) || !CFG_RE_COL.test(col) || !condicion) return null;
  const r = { nombre, pestana, hoja, col, label: _cfgTexto(d.label, 80) || col, unidad: _cfgTexto(d.unidad, 12), tipoCampo, condicion,
    valor: _cfgNumONulo(d.valor), min: _cfgNumONulo(d.min), max: _cfgNumONulo(d.max), cada: _cfgNumONulo(d.cada),
    opciones: _cfgListaTextos(d.opciones, 40, 30), equipos: _cfgListaTextos(d.equipos, 60, 300),
    orden: !!d.orden, plantilla: CFG_RE_ID.test(String(d.plantilla || '')) ? String(d.plantilla) : '',
    prioridad: CFG_PRIORIDADES.includes(d.prioridad) ? d.prioridad : 'Media', descripcion: _cfgTexto(d.descripcion, 120), mensaje: _cfgTexto(d.mensaje, 200) };
  const malNumero = { mayor: r.valor === null, menor: r.valor === null, fuera: r.min === null && r.max === null, cada: !(r.cada > 0), igual: true }[condicion];
  if (tipoCampo === 'lista' ? condicion !== 'igual' || !r.opciones.length : malNumero) return null;
  if (!r.orden && !r.mensaje) return null;
  return r;
}

function _autoValidarSla(d) {
  if (!d || typeof d !== 'object' || !d.horas || typeof d.horas !== 'object') return null;
  const horas = {};
  CFG_PRIORIDADES.forEach(p => { const v = _cfgNumONulo(d.horas[p]); horas[p] = v !== null && v > 0 && v <= 8760 ? v : null; });
  return Object.values(horas).some(v => v !== null) ? { nombre: 'Tiempos de atención', horas } : null;
}

function _autoValidarCierre(d) {
  if (!d || typeof d !== 'object') return null;
  const r = { nombre: 'Requisitos para cerrar', tipos: _cfgListaTextos(d.tipos, 40, 30) };
  Object.keys(AUTO_REQUISITOS).forEach(k => { r[k] = !!d[k]; });
  return Object.keys(AUTO_REQUISITOS).some(k => r[k]) ? r : null;
}

function _autoValidar(tipo, datos) {
  if (tipo === 'regla') return _autoValidarRegla(datos);
  if (tipo === 'sla') return _autoValidarSla(datos);
  if (tipo === 'cierre') return _autoValidarCierre(datos);
  return null;
}

/* ── Reglas: al guardar una lectura ── */

/** "Mayor que 130 psi", "Cada 2000 h", "Queda en Bajo". */
function _autoTextoCondicion(r) {
  if (r.condicion === 'cada') return `Cada ${r.cada}${r.unidad ? ' ' + r.unidad : ''}`;
  return _cfgTextoCondicion(r);
}

/** Las reglas que cumple una lectura. Se mira ANTES de guardarla: "cada N"
 *  compara con la lectura anterior del mismo equipo (se cumple al pasar un
 *  múltiplo de N; sin lectura anterior, todavía no). */
function _autoReglasQueSeCumplen(sede, p, equipo, fecha, porColumna) {
  return _cfgActivos(sede, 'regla').map(x => x.Datos)
    .filter(r => r.hoja === p.hoja && (!r.equipos.length || r.equipos.includes(equipo)))
    .filter(r => {
      if (r.condicion !== 'cada') return _cfgAlertaSeCumple(r, porColumna[r.col]);
      const v = parseFloat(String(porColumna[r.col] ?? '').replace(',', '.'));
      const ant = isFinite(v) ? _lecturaAnterior(p.key, equipo, r.col, fecha) : null;
      return !!ant && Math.floor(v / r.cada) > Math.floor(ant.valor / r.cada);
    })
    .map(r => ({ r, valor: String(porColumna[r.col]) }));
}

function _autoDetalle(r, valor) {
  const unidad = r.tipoCampo === 'lista' || !r.unidad ? '' : ' ' + r.unidad;
  return r.condicion === 'cada' ? `${r.label} llegó a ${valor}${unidad}` : `${r.label} en ${valor}${unidad}`;
}

/** Una orden abierta que ya propuso esta regla para el equipo. */
function _autoOrdenAbiertaDeRegla(r, equipo) {
  const marca = `Regla "${r.nombre}"`;
  return allOrdenes.find(o => AUTO_ESTADOS_ABIERTOS.includes(o.Estado || 'Borrador') && o.Equipo === equipo && String(o.Observaciones || '').includes(marca)) || null;
}

/** Después de guardar la lectura: lo que dicen las reglas que se cumplieron.
 *  Devuelve los textos para el mensaje de la lectura; si el técnico acepta
 *  abrir una orden, la deja llena en "Nueva orden" (y no sigue con las
 *  demás: ya cambió de pantalla). */
async function _autoDespuesDeLectura(cumplidas, { equipo, codigo, fecha }) {
  // Primero lo que solo se le dice al técnico (no cambia de pantalla).
  const textos = cumplidas.filter(x => !x.r.orden).map(({ r }) => `${r.nombre}: ${r.mensaje}`);
  textos.forEach(t => aviso(t, 'advertencia'));
  for (const { r, valor } of cumplidas.filter(x => x.r.orden)) {
    const detalle = _autoDetalle(r, valor);
    const abierta = _autoOrdenAbiertaDeRegla(r, equipo);
    if (abierta) { textos.push(`${r.nombre}: ya está abierta la orden ${abierta.NumeroOrden || abierta.id}.`); continue; }
    const si = await confirmarAccion({ titulo: `Regla "${r.nombre}"`,
      texto: (r.mensaje ? r.mensaje + ' ' : '') + `${detalle} en ${equipo}. ¿Abrir la orden de trabajo ya llena, para revisarla y guardarla?`,
      aceptar: 'Abrir la orden', cancelar: 'Ahora no' });
    if (si) { await _autoAbrirOrden(r, { equipo, codigo, fecha, detalle }); textos.push(`${r.nombre}: orden abierta en "Nueva orden".`); break; }
    textos.push(`${r.nombre}: la orden quedó sin abrir.`);
  }
  return textos;
}

/** Deja "Nueva orden" llena con lo que dice la regla. */
async function _autoAbrirOrden(r, { equipo, codigo, fecha, detalle }) {
  await showPanel('nueva');
  const sel = document.getElementById('f_equipo');
  if (sel && [...sel.options].some(o => o.value === equipo)) { sel.value = equipo; sel.dispatchEvent(new Event('change')); }
  const plantilla = r.plantilla ? _cfgItem(operacionActual, r.plantilla) : null;
  if (plantilla && plantilla.Estado === 'Activo') await aplicarPlantillaOrden(r.plantilla);
  else {
    document.getElementById('f_descripcion').value = r.descripcion || `${r.nombre} — ${equipo}`;
    const tipo = document.getElementById('f_tipo');
    const sugerido = r.condicion === 'cada' ? 'Preventivo' : 'Correctivo';
    if ([...tipo.options].some(o => o.value === sugerido)) tipo.value = sugerido;
    document.getElementById('f_prioridad').value = r.prioridad;
  }
  const obs = document.getElementById('f_observaciones');
  const nota = `Regla "${r.nombre}": ${detalle} en la lectura ${codigo} del ${fmtFecha(fecha)}.`;
  obs.value = obs.value.trim() ? obs.value.trim() + '\n' + nota : nota;
  aviso('La orden de la regla quedó lista: revísala, fírmala y guárdala.', 'info');
}

/* ── Tiempos de atención (SLA) ── */

function _autoSla(o, sede = operacionActual, ahora = Date.now()) {
  if (!o || !AUTO_ESTADOS_ABIERTOS.includes(o.Estado || 'Borrador')) return null;
  const sla = _cfgActivos(sede, 'sla')[0];
  const horas = sla ? sla.Datos.horas[o.Prioridad || 'Media'] : null;
  const inicio = Date.parse(o.FechaCreacion || '');
  if (!horas || !isFinite(inicio)) return null;
  const vence = inicio + horas * 3600e3;
  return { vence, horas, vencida: ahora > vence, falta: vence - ahora };
}

function _autoDuracion(ms) {
  const h = Math.abs(ms) / 3600e3;
  if (h < 1) return Math.max(1, Math.round(h * 60)) + ' min';
  return h < 48 ? Math.round(h) + ' h' : Math.round(h / 24) + ' d';
}

/** La etiqueta de tiempo de una orden abierta ('' si no aplica). */
function _autoHtmlSla(o) {
  const s = _autoSla(o);
  if (!s) return '';
  const cerca = !s.vencida && s.falta < s.horas * 3600e3 * 0.25;
  return String(html`<span class="badge auto-sla${s.vencida ? ' auto-sla-vencida' : cerca ? ' auto-sla-cerca' : ''}" title="Tiempo para cerrar una orden de prioridad ${o.Prioridad || 'Media'}: ${s.horas} h">${s.vencida ? 'Fuera de tiempo hace ' + _autoDuracion(s.falta) : 'Vence en ' + _autoDuracion(s.falta)}</span>`);
}

/** Cuántas órdenes abiertas de la sede están fuera de tiempo. */
function _autoFueraDeTiempo(ordenes) {
  return ordenes.filter(o => { const s = _autoSla(o); return s && s.vencida; }).length;
}

/* ── Requisitos para cerrar ── */

/** Los requisitos que aplican a la orden (null si ninguno). */
function _autoRequisitosCierre(o, sede = operacionActual) {
  const c = _cfgActivos(sede, 'cierre')[0];
  if (!c || !o) return null;
  const d = c.Datos;
  return d.tipos.length && !d.tipos.includes(o.TipoMantenimiento) ? null : d;
}

function _autoTareasDelEditor() {
  const filas = [...document.querySelectorAll('#e_tbody_tareas tr.tr-tarea-principal')].filter(tr => (tr.querySelector('input')?.value || '').trim());
  return { tareasTotal: filas.length, tareasHechas: filas.filter(tr => tr.querySelector('input[type="checkbox"]')?.checked).length };
}

/** Lo que le falta a la orden para cerrarse ('' si nada). */
function _autoFaltaParaCerrar(o, { firma, horas, tiempo, tareasHechas = 0, tareasTotal = 0 }) {
  const d = _autoRequisitosCierre(o);
  if (!d) return '';
  const falta = [];
  if (d.firma && !firma) falta.push('la firma del técnico que la ejecuta');
  if (d.horas && !String(horas || '').trim()) falta.push('las horas del equipo');
  if (d.tiempo && !String(tiempo || '').trim()) falta.push('el tiempo real del trabajo');
  if (d.tareas && tareasHechas < tareasTotal) falta.push(`marcar todas las tareas (van ${tareasHechas} de ${tareasTotal})`);
  return falta.length ? `Para cerrar ${d.tipos.length ? 'una orden de ' + o.TipoMantenimiento : 'la orden'} falta: ${falta.join(', ')}.` : '';
}

function _autoTextoRequisitos(d) {
  return Object.keys(AUTO_REQUISITOS).filter(k => d[k]).map(k => AUTO_REQUISITOS[k].toLowerCase()).join(', ');
}
const _autoMayuscula = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/* ── Lo que cambió (para propuestas, historial y notas) ── */

function _autoCambios(tipo, antes, d) {
  if (tipo === 'regla') {
    const que = r => `${r.label}: ${_autoTextoCondicion(r)}${r.equipos.length ? ' en ' + r.equipos.join(', ') : ''} → ${[r.orden ? 'proponer orden ' + r.prioridad : '', r.mensaje ? 'decir "' + r.mensaje + '"' : ''].filter(Boolean).join(' y ')}`;
    if (!antes) return [`Regla nueva "${d.nombre}": ${que(d)}.`];
    return que(antes) === que(d) && antes.nombre === d.nombre ? [] : [`Regla "${d.nombre}": ahora ${que(d)} (antes ${que(antes)}).`];
  }
  if (tipo === 'sla') {
    const texto = x => AUTO_PRIORIDADES_ORDEN.map(p => `${p} ${x.horas[p] ? x.horas[p] + ' h' : 'sin tiempo'}`).join(', ');
    return !antes ? [`Tiempos de atención: ${texto(d)}.`] : texto(antes) === texto(d) ? [] : [`Tiempos de atención: ${texto(d)} (antes ${texto(antes)}).`];
  }
  const texto = x => `${_autoTextoRequisitos(x)}${x.tipos.length ? ' (órdenes de ' + x.tipos.join(', ') + ')' : ' (todas las órdenes)'}`;
  return !antes ? [`Para cerrar una orden se exige: ${texto(d)}.`] : texto(antes) === texto(d) ? [] : [`Para cerrar se exige: ${texto(d)} (antes ${texto(antes)}).`];
}

/* ── Pantalla: Configuración → Automatización ── */

function renderCfgAutomatizacion() {
  const cont = document.getElementById('cfgAutomatizacion');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'automatizacion') { cont.innerHTML = String(_autoHtmlEditor()); return; }
  const sede = operacionActual;
  const reglas = _cfgDe(sede).publicada.filter(x => x.Tipo === 'regla').sort((a, b) => a.Datos.nombre.localeCompare(b.Datos.nombre, 'es'));
  const sla = _cfgDe(sede).publicada.find(x => x.Tipo === 'sla');
  const cierre = _cfgDe(sede).publicada.find(x => x.Tipo === 'cierre');
  const hayPestanas = _pestanasConFormularioDe(sede).length > 0;
  const propuesta = esAdmin() ? '' : ' (queda como propuesta)';
  const nombrePlantilla = id => (_cfgItem(sede, id) || {}).Nombre || '';
  cont.innerHTML = String(html`
    <h3 class="cfg-h3">Reglas sobre las lecturas</h3>
    <p class="cap-sub cfg-p">"Si al guardar una lectura pasa esto → proponer una orden de trabajo y/o decirle algo al técnico." Sirve para lo que se sale de lo normal (presión alta, aceite bajo) y para el mantenimiento por uso: "cada 2.000 h del horómetro, cambio de aceite". La orden no se guarda sola: se abre llena para revisarla y enviarla a aprobación.</p>
    ${hayPestanas ? html`<div class="cfg-acciones"><button type="button" class="btn btn-primary" data-onclick="cfgNuevaRegla()">Nueva regla${propuesta}</button></div>`
      : html`<div class="card mb-16"><div class="card-body relleno-18 cap-sub">Las reglas son sobre las lecturas de Reportes: primero crea una pestaña de lecturas con su formato.</div></div>`}
    ${reglas.length ? html`<div class="card mb-16"><div class="card-body relleno-14"><div class="desplazable"><table class="tabla-datos cfg-tabla">
      <thead><tr><th>Regla</th><th>Si</th><th>Entonces</th><th>Estado</th><th class="cfg-der">Acciones</th></tr></thead>
      <tbody>${reglas.map(it => { const r = it.Datos; return html`<tr${it.Estado === 'Archivado' ? html.crudo(' class="cfg-fila-archivada"') : ''}>
        <td class="cfg-fuerte">${r.nombre}</td>
        <td>${r.label}: ${_autoTextoCondicion(r)}<br><span class="cfg-sub">${r.equipos.length ? r.equipos.join(', ') : 'Todos los equipos de la pestaña'}</span></td>
        <td>${r.orden ? html`Proponer orden ${r.prioridad}${r.plantilla && nombrePlantilla(r.plantilla) ? html` con la plantilla "${nombrePlantilla(r.plantilla)}"` : ''}` : ''}${r.orden && r.mensaje ? html`<br>` : ''}${r.mensaje ? html`Decir: "${r.mensaje}"` : ''}</td>
        <td>${_cfgHtmlEstadoItem(sede, it)}</td>
        <td class="cfg-der cfg-nowrap">${it.Estado === 'Archivado' ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarRegla(${html.arg(it.Id)})">Cambiar</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(it.Id)})">${it.Estado === 'Archivado' ? 'Volver a activar' : 'Archivar'}</button></td>
      </tr>`; })}</tbody></table></div></div></div>` : ''}

    <h3 class="cfg-h3">Tiempos de atención</h3>
    <p class="cap-sub cfg-p">Las horas que tiene una orden para cerrarse, según su prioridad. Las órdenes abiertas muestran cuánto les falta o desde cuándo están fuera de tiempo.</p>
    <div class="card mb-16"><div class="card-body relleno-14 cfg-auto-fila">
      <span>${sla ? html`${AUTO_PRIORIDADES_ORDEN.map(p => html`<span class="cfg-chip">${p}: ${sla.Datos.horas[p] ? sla.Datos.horas[p] + ' h' : '—'}</span> `)} ${_cfgHtmlEstadoItem(sede, sla)}` : html`<span class="cap-sub">Sin tiempos definidos.</span>`}</span>
      <span class="cfg-cabeza-acciones"><button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarSla()">${sla ? 'Cambiar' : 'Definir'}${propuesta}</button>
        ${sla ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(sla.Id)})">${sla.Estado === 'Archivado' ? 'Volver a activar' : 'Quitar'}</button>` : ''}</span>
    </div></div>

    <h3 class="cfg-h3">Requisitos para cerrar una orden</h3>
    <p class="cap-sub cfg-p">Lo que una orden tiene que tener para poder cerrarse, además de la fecha, quién la ejecutó y las observaciones.</p>
    <div class="card mb-16"><div class="card-body relleno-14 cfg-auto-fila">
      <span>${cierre ? html`${_autoMayuscula(_autoTextoRequisitos(cierre.Datos))}${cierre.Datos.tipos.length ? html` <span class="cfg-sub">(órdenes de ${cierre.Datos.tipos.join(', ')})</span>` : html` <span class="cfg-sub">(todas las órdenes)</span>`} ${_cfgHtmlEstadoItem(sede, cierre)}` : html`<span class="cap-sub">Sin requisitos extra.</span>`}</span>
      <span class="cfg-cabeza-acciones"><button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarCierre()">${cierre ? 'Cambiar' : 'Definir'}${propuesta}</button>
        ${cierre ? html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(cierre.Id)})">${cierre.Estado === 'Archivado' ? 'Volver a activar' : 'Quitar'}</button>` : ''}</span>
    </div></div>`);
}

function cfgNuevaRegla() {
  const p = _pestanasConFormularioDe(operacionActual)[0];
  if (!p) return;
  _cfgEdicion = { sub: 'automatizacion', tipo: 'regla', id: _cfgNuevoId(), nuevo: true, versionBase: 0,
    datos: { nombre: '', pestana: p.key, hoja: p.hoja, col: '', label: '', unidad: '', tipoCampo: 'numero', condicion: 'mayor', valor: '', min: '', max: '', cada: '',
      opciones: [], equipos: [], orden: true, plantilla: '', prioridad: 'Alta', descripcion: '', mensaje: '' } };
  renderCfgAutomatizacion();
}

function cfgEditarRegla(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  _cfgEdicion = { sub: 'automatizacion', tipo: 'regla', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))) };
  renderCfgAutomatizacion();
}

/** Tiempos de atención y requisitos para cerrar: uno por sede (se cambia el que hay). */
function _autoEditarUnico(tipo, vacio) {
  const item = _cfgDe(operacionActual).publicada.find(x => x.Tipo === tipo);
  if (item && _cfgAvisarPendiente(item.Id)) return;
  _cfgEdicion = item
    ? { sub: 'automatizacion', tipo, id: item.Id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))), volverActivo: item.Estado === 'Archivado' }
    : { sub: 'automatizacion', tipo, id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: vacio };
  renderCfgAutomatizacion();
}

function cfgEditarSla() { _autoEditarUnico('sla', { horas: { Urgente: 4, Alta: 24, Media: 72, Baja: 168 } }); }
function cfgEditarCierre() { _autoEditarUnico('cierre', { tipos: [], firma: true, horas: false, tiempo: false, tareas: true }); }

function _autoHtmlEditor() {
  const e = _cfgEdicion;
  if (e.tipo === 'sla') return _autoHtmlEditorSla(e);
  if (e.tipo === 'cierre') return _autoHtmlEditorCierre(e);
  return _autoHtmlEditorRegla(e);
}

function _autoHtmlEditorRegla(e) {
  const d = e.datos, sede = operacionActual;
  const pestanas = _pestanasConFormularioDe(sede);
  const variables = _cfgVariablesParaAlerta(sede, d.pestana);
  const v = variables.find(x => x.col === d.col);
  const equiposPestana = [...new Set(variables.flatMap(x => x.equipos))];
  const condiciones = v && v.tipoCampo === 'lista' ? ['igual'] : ['mayor', 'menor', 'fuera', 'cada'];
  const plantillas = _cfgActivos(sede, 'plantilla');
  const u = v && v.unidad ? ` (${v.unidad})` : '';
  return html`
    <div class="card"><div class="card-head">${e.nuevo ? 'Nueva regla' : 'Cambiar la regla'}</div>
      <div class="card-body relleno-18">
        <div class="rejilla-campos">
          <div class="field"><label for="cfgRegNombre">Nombre de la regla *</label><input id="cfgRegNombre" maxlength="60" value="${d.nombre}" placeholder="Cambio de aceite cada 2.000 h" data-onchange="_cfgEditarValor('nombre', this.value)"></div>
          <div class="field"><label for="cfgAlePestana">Cuando se guarde una lectura de *</label><select id="cfgAlePestana" data-onchange="_cfgAlertaPestana(this.value)">
            ${pestanas.map(p => html`<option value="${p.key}"${p.key === d.pestana ? html.crudo(' selected') : ''}>${p.label}</option>`)}</select></div>
          <div class="field"><label for="cfgAleVariable">Y la variable *</label><select id="cfgAleVariable" data-onchange="_cfgAlertaVariable(this.value)">
            <option value="">Elegir…</option>${variables.map(x => html`<option value="${x.col}"${x.col === d.col ? html.crudo(' selected') : ''}>${x.label}${x.unidad ? ` [${x.unidad}]` : ''} (${x.formato})</option>`)}</select></div>
        </div>
        ${v ? html`
          <div class="rejilla-campos">
            <div class="field"><label for="cfgAleCondicion">Cumpla *</label><select id="cfgAleCondicion" data-onchange="_cfgAlertaCondicion(this.value)">
              ${condiciones.map(c => html`<option value="${c}"${c === d.condicion ? html.crudo(' selected') : ''}>${AUTO_CONDICIONES[c]}</option>`)}</select></div>
            ${d.condicion === 'mayor' || d.condicion === 'menor' ? html`<div class="field"><label for="cfgAleValor">Valor *${u}</label><input id="cfgAleValor" inputmode="decimal" value="${d.valor ?? ''}" data-onchange="_cfgAlertaNumero('valor', this.value)"></div>` : ''}
            ${d.condicion === 'fuera' ? html`<div class="field"><label for="cfgAleMin">Normal desde${u}</label><input id="cfgAleMin" inputmode="decimal" value="${d.min ?? ''}" data-onchange="_cfgAlertaNumero('min', this.value)"></div>
              <div class="field"><label for="cfgAleMax">hasta</label><input id="cfgAleMax" inputmode="decimal" value="${d.max ?? ''}" data-onchange="_cfgAlertaNumero('max', this.value)"></div>` : ''}
            ${d.condicion === 'cada' ? html`<div class="field"><label for="cfgRegCada">Cada *${u}</label><input id="cfgRegCada" inputmode="decimal" value="${d.cada ?? ''}" placeholder="2000" data-onchange="_cfgAlertaNumero('cada', this.value)">
              <div class="cap-sub">Se cumple cuando la lectura pasa un múltiplo (2.000, 4.000…) desde la anterior del equipo.</div></div>` : ''}
          </div>
          ${d.condicion === 'igual' ? html`<fieldset class="cfg-grupo-equipos"><legend>Cuando quede en *</legend>
            ${v.opciones.map(o => html`<label class="cfg-equipo"><input type="checkbox" value="${o}"${d.opciones.includes(o) ? html.crudo(' checked') : ''} data-onchange="_cfgAlertaOpcion(this.value, this.checked)"> ${o}</label>`)}</fieldset>` : ''}
          <h3 class="cfg-h3">Equipos (opcional)</h3>
          <p class="cap-sub cfg-p">Si no eliges ninguno, aplica a todos los de la pestaña.</p>
          <div class="cfg-equipos">${equiposPestana.map(eq => html`<label class="cfg-equipo"><input type="checkbox" value="${eq}"${d.equipos.includes(eq) ? html.crudo(' checked') : ''} data-onchange="_cfgMarcarEquipo(this.value, this.checked)"> ${eq}</label>`)}</div>
          <h3 class="cfg-h3">Entonces</h3>
          <label class="cfg-check"><input type="checkbox" id="cfgRegOrden"${d.orden ? html.crudo(' checked') : ''} data-onchange="_autoReglaOrden(this.checked)"> Proponer una orden de trabajo (se abre llena para revisarla y guardarla)</label>
          ${d.orden ? html`<div class="rejilla-campos" style="margin-top:8px">
            <div class="field"><label for="cfgRegPlantilla">Con la plantilla</label><select id="cfgRegPlantilla" data-onchange="_autoReglaPlantilla(this.value)">
              <option value="">Sin plantilla</option>${plantillas.map(p => html`<option value="${p.Id}"${p.Id === d.plantilla ? html.crudo(' selected') : ''}>${p.Nombre}</option>`)}</select></div>
            ${d.plantilla ? '' : html`<div class="field"><label for="cfgRegDescripcion">Descripción de la orden</label><input id="cfgRegDescripcion" maxlength="120" value="${d.descripcion}" placeholder="${d.nombre || 'Revisar el equipo'}" data-onchange="_cfgEditarValor('descripcion', this.value)"></div>
              <div class="field"><label for="cfgRegPrioridad">Prioridad</label><select id="cfgRegPrioridad" data-onchange="_cfgEditarValor('prioridad', this.value)">
                ${CFG_PRIORIDADES.map(p => html`<option value="${p}"${p === d.prioridad ? html.crudo(' selected') : ''}>${p}</option>`)}</select></div>`}
          </div>` : ''}
          <div class="field" style="margin-top:10px"><label for="cfgRegMensaje">Decirle al técnico (opcional)</label><input id="cfgRegMensaje" maxlength="200" value="${d.mensaje}" placeholder="Detén el equipo y avisa al supervisor de turno" data-onchange="_cfgEditarValor('mensaje', this.value)"></div>` : ''}
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _autoReglaOrden(si) { _cfgEdicion.datos.orden = !!si; _cfgRepintarEditor(); }
function _autoReglaPlantilla(id) { _cfgEdicion.datos.plantilla = id; _cfgRepintarEditor(); }

function _autoHtmlEditorSla(e) {
  const d = e.datos;
  return html`
    <div class="card"><div class="card-head">Tiempos de atención</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">Horas que tiene una orden para cerrarse desde que se crea. Deja vacía una prioridad para no medirla.</p>
        <div class="rejilla-campos">${AUTO_PRIORIDADES_ORDEN.map(p => html`<div class="field"><label for="cfgSla${p}">${p} (horas)</label>
          <input id="cfgSla${p}" inputmode="decimal" value="${d.horas[p] ?? ''}" data-onchange="_autoSlaHoras(${html.arg(p)}, this.value)"></div>`)}</div>
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _autoSlaHoras(prioridad, valor) { _cfgEdicion.datos.horas[prioridad] = String(valor).trim().replace(',', '.'); }

function _autoHtmlEditorCierre(e) {
  const d = e.datos;
  const tipos = _tiposOrdenSede();
  return html`
    <div class="card"><div class="card-head">Requisitos para cerrar una orden</div>
      <div class="card-body relleno-18">
        <fieldset class="cfg-grupo-equipos"><legend>Para cerrar se exige *</legend>
          ${Object.entries(AUTO_REQUISITOS).map(([k, t]) => html`<label class="cfg-equipo"><input type="checkbox" value="${k}"${d[k] ? html.crudo(' checked') : ''} data-onchange="_autoRequisito(this.value, this.checked)"> ${t}</label>`)}</fieldset>
        <h3 class="cfg-h3">Tipos de orden (opcional)</h3>
        <p class="cap-sub cfg-p">Si no eliges ninguno, aplica a todas las órdenes.</p>
        <div class="cfg-equipos">${tipos.map(t => html`<label class="cfg-equipo"><input type="checkbox" value="${t}"${d.tipos.includes(t) ? html.crudo(' checked') : ''} data-onchange="_autoTipoCierre(this.value, this.checked)"> ${t}</label>`)}</div>
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _autoRequisito(clave, si) { if (Object.prototype.hasOwnProperty.call(AUTO_REQUISITOS, clave)) _cfgEdicion.datos[clave] = !!si; }
function _autoTipoCierre(tipo, si) {
  const d = _cfgEdicion.datos;
  d.tipos = d.tipos.filter(x => x !== tipo);
  if (si) d.tipos.push(tipo);
}

/* ── Preparar para publicar o proponer ── */

function _autoPrepararRegla(sede, e) {
  const d = e.datos;
  if (!_cfgTexto(d.nombre, 60)) return { error: 'Escribe el nombre de la regla.' };
  if (!d.col) return { error: 'Elige la variable.' };
  if (d.condicion === 'igual' && !d.opciones.length) return { error: 'Marca en qué valores se cumple.' };
  if ((d.condicion === 'mayor' || d.condicion === 'menor') && (d.valor === '' || !isFinite(Number(d.valor)))) return { error: 'Escribe el valor (un número; usa punto para decimales).' };
  if (d.condicion === 'cada' && !(Number(d.cada) > 0)) return { error: 'Escribe cada cuánto (un número mayor que cero).' };
  if (d.condicion === 'fuera') {
    const mal = _cfgErrorRango(d);
    if (mal) return { error: 'En el rango, ' + mal };
    if ((d.min === '' || d.min == null) && (d.max === '' || d.max == null)) return { error: 'Escribe al menos uno de los límites del rango.' };
  }
  if (!d.orden && !_cfgTexto(d.mensaje, 200)) return { error: 'Elige qué hace la regla: proponer una orden o decirle algo al técnico.' };
  const datos = _autoValidarRegla(d);
  return datos ? { datos } : { error: 'Revisa la regla: falta algún dato.' };
}

function _autoPrepararSla(sede, e) {
  const horas = e.datos.horas;
  const mal = CFG_PRIORIDADES.find(p => String(horas[p] ?? '').trim() && !(Number(horas[p]) > 0 && Number(horas[p]) <= 8760));
  if (mal) return { error: `Las horas de ${mal} tienen que ser un número entre 1 y 8760.` };
  const datos = _autoValidarSla(e.datos);
  return datos ? { datos } : { error: 'Escribe las horas de al menos una prioridad.' };
}

function _autoPrepararCierre(sede, e) {
  const datos = _autoValidarCierre(e.datos);
  return datos ? { datos } : { error: 'Marca al menos un requisito.' };
}
